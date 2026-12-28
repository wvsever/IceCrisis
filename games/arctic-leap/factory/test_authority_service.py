import base64
import http.client
import json
import socket
import ssl
import subprocess
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from authority import Authority, Refused, initialize
from authority_service import ProducerInterface, Server, authenticate, files_from_wire, ReadOnlyAPI
from authority_remote import observe,run_observation
from authority_client import invoke
from test_publish_candidate import MANIFEST, MAIN, fixture

class API:
    def get(self,path):
        if path=="git/ref/heads/main":
            return {"object":{"sha":MAIN}}
        return {"tree":{"sha":"b"*40}}

class ServiceTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.db=Path(self.tmp.name)/"db"
        initialize(self.db,MANIFEST,[1,2])
        self.store=Authority(self.db,MANIFEST,[1,2],API(),lambda:1000000)
        def identity(header):
            if header=="Bearer test-one":
                return 1
            if header=="Bearer test-two":
                return 2
            raise Refused("UNAUTHORIZED")
        self.interface=ProducerInterface(self.store,identity)
        self.server=Server(("127.0.0.1",0),self.interface)
        self.thread=threading.Thread(target=self.server.serve_forever,daemon=True)
        self.thread.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.thread.join,2)
        self.addCleanup(self.server.shutdown)
    def call(self,operation,body,header="Bearer test-one",raw=None):
        c=http.client.HTTPConnection("127.0.0.1",self.server.server_port,timeout=10)
        try:
            c.request("POST","/v1/"+operation,body=json.dumps(body) if raw is None else raw,
                      headers={"Content-Type":"application/json","Authorization":header})
            response=c.getresponse()
            return response.status,json.loads(response.read())
        finally:
            c.close()
    def claim(self):
        return {"asset":"iceberg","requestId":"1"*32,"capability":"aa"*32,"ttl":60}
    def test_authentication_scope_and_request_replay(self):
        claim=self.claim()
        status,result=self.call("claim",claim)
        self.assertEqual(status,200)
        self.assertEqual(result["result"]["actorId"],1)
        self.assertEqual(self.call("claim",claim)[1],result)
        self.assertEqual(self.call("status",{"requestId":"1"*32},"Bearer test-two")[0],404)
        self.assertEqual(self.call("claim",dict(claim,actorId=2))[1]["code"],"INVALID_REQUEST")
        self.assertEqual(self.call("claim",claim,"Bearer test-two")[1]["code"],"REQUEST_CONFLICT")
        self.assertEqual(self.call("discover",{},"Bearer invalid")[0],401)
        self.assertEqual(self.store.telemetry()["authorizationFailures"],1)
    def test_submit_and_recover_exact_receipt(self):
        self.assertEqual(self.call("claim",self.claim())[0],200)
        body={"asset":"iceberg","requestId":"2"*32,"capability":"aa"*32,"fence":1,"base":MAIN,
              "files":{k:base64.b64encode(v).decode() for k,v in fixture().items()}}
        with patch("authority.lookup",side_effect=lambda api,tree,path: {"manifest":True} if path.endswith("manifest.json") else None),patch("authority.read_remote",return_value=MANIFEST),patch("authority.check_dependencies"):
            status,result=self.call("submit",body)
            self.assertEqual(status,200)
            self.assertEqual(self.call("submit",body)[1],result)
        receipt=self.call("publication-status",{"requestId":"2"*32})[1]["result"]
        self.assertEqual(receipt["authority"],result["result"])
        self.assertIsNone(receipt["gitProjection"])
        self.assertEqual(self.call("project",{"requestId":"2"*32})[1]["code"],"UNKNOWN_OPERATION")
    def test_malformed_and_duplicate_fields(self):
        self.assertEqual(self.call("discover",{},raw='{"x":1,"x":2}')[1]["code"],"INVALID_REQUEST")
        self.assertEqual(self.call("check",{"asset":"iceberg","capability":"bad","fence":1})[1]["code"],"INVALID_CAPABILITY")
        with self.assertRaisesRegex(Refused,"INVALID_FILES"):
            files_from_wire({"../secret":"YQ=="})
        with self.assertRaisesRegex(Refused,"INVALID_FILES"):
            files_from_wire({"x":"not base64"})
    def test_errors_never_expose_private_messages(self):
        with patch.object(self.store,"discover",side_effect=ValueError("private secret must not appear")):
            status,result=self.call("discover",{})
        self.assertEqual(status,503)
        self.assertEqual(result,{"ok":False,"code":"OPERATION_FAILED_RECONCILE"})
    def test_no_producer_write_api(self):
        with self.assertRaisesRegex(Refused,"UNAUTHORIZED"):
            ReadOnlyAPI("wvsever/IceCrisis","x").call("POST","git/refs",{})
    def test_identity_authenticates_fixed_github_endpoint(self):
        from unittest.mock import MagicMock
        response=MagicMock()
        response.__enter__.return_value=response
        response.read.return_value=b'{"id":42,"type":"User"}'
        payload={"operation":"identity","token":"a"*30}
        with patch("authority_remote.opener") as factory:
            factory.return_value.open.return_value=response
            self.assertEqual(observe(payload),{"status":"ok","actorId":42})
            req=factory.return_value.open.call_args.args[0]
            self.assertEqual(req.full_url,"https://api.github.com/user")
            response.read.return_value=b'{"id":42,"type":"Bot"}'
            self.assertEqual(observe(payload),{"status":"unauthorized"})
            response.read.return_value=b'{"id":42,"id":43,"type":"User"}'
            self.assertEqual(observe(payload),{"status":"unavailable"})
        with patch("authority_service.run_observation",return_value={"status":"ok","actorId":42}):
            self.assertEqual(authenticate("Bearer "+"a"*30),42)
        with patch("authority_service.run_observation",return_value={"status":"unauthorized"}):
            with self.assertRaisesRegex(Refused,"UNAUTHORIZED"):
                authenticate("Bearer "+"a"*30)
        with patch("authority_service.run_observation",return_value={"status":"unavailable"}):
            with self.assertRaisesRegex(Refused,"AUTHENTICATION_UNAVAILABLE"):
                authenticate("Bearer "+"a"*30)

    def test_exact_ref_observation_requires_ref_identity_and_commit_type(self):
        from unittest.mock import MagicMock
        from urllib.error import HTTPError
        from publish_candidate import optional_ref
        ref="refs/heads/arctic-leap/candidate/iceberg/"+"a"*64
        payload={"operation":"ref","token":"a"*30,"repo":"wvsever/IceCrisis","ref":ref}
        response=MagicMock()
        response.__enter__.return_value=response
        with patch("authority_remote.opener") as factory:
            factory.return_value.open.return_value=response
            for returned_ref,kind,sha,expected in (
                (ref,"commit",MAIN,{"status":"ok","sha":MAIN}),
                ("refs/heads/main","commit",MAIN,{"status":"unavailable"}),
                (ref,"tag",MAIN,{"status":"unavailable"}),
                (ref,"commit","invalid",{"status":"unavailable"})):
                response.read.return_value=json.dumps({"ref":returned_ref,
                    "object":{"type":kind,"sha":sha}}).encode()
                self.assertEqual(observe(payload),expected)
            self.assertEqual(factory.return_value.open.call_args.args[0].full_url,
                             "https://api.github.com/repos/wvsever/IceCrisis/git/ref/"+ref.removeprefix("refs/"))
            response.read.return_value=b"x"*65537
            self.assertEqual(observe(payload),{"status":"unavailable"})
            factory.return_value.open.side_effect=HTTPError("https://api.github.com",404,"private",{},None)
            self.assertEqual(observe(payload),{"status":"not-found"})
            factory.return_value.open.side_effect=HTTPError("https://api.github.com",302,"private",{},None)
            self.assertEqual(observe(payload),{"status":"unavailable"})
        api=ReadOnlyAPI("wvsever/IceCrisis","a"*30)
        with patch("authority_service.run_observation",return_value={"status":"not-found"}):
            self.assertIsNone(optional_ref(api,ref.removeprefix("refs/heads/")))
            with self.assertRaisesRegex(Refused,"REMOTE_REF_UNAVAILABLE"):
                api.get("git/ref/heads/main")
        with patch("authority_service.run_observation",return_value={"status":"ok","sha":MAIN}):
            self.assertEqual(api.get("git/ref/heads/main")["object"]["sha"],MAIN)

    def test_projection_create_worker_validates_exact_create_only_response(self):
        from unittest.mock import MagicMock
        from urllib.error import HTTPError
        from authority_projection_ref import create_ref
        from authority_projection_api import ProjectionAPI
        ref="refs/heads/arctic-leap/candidate/iceberg/"+"a"*64
        body={"ref":ref,"sha":MAIN}
        payload=dict(body,operation="create-ref",token="a"*30,repo="wvsever/IceCrisis")
        response=MagicMock()
        response.__enter__.return_value=response
        response.status=201
        with patch("authority_projection_ref.opener") as factory:
            factory.return_value.open.return_value=response
            for returned_ref,kind,sha,expected in (
                (ref,"commit",MAIN,{"status":"created","ref":ref,"sha":MAIN}),
                ("refs/heads/main","commit",MAIN,{"status":"uncertain"}),
                (ref,"tag",MAIN,{"status":"uncertain"}),
                (ref,"commit","b"*40,{"status":"uncertain"})):
                response.read.return_value=json.dumps({"ref":returned_ref,
                    "object":{"type":kind,"sha":sha}}).encode()
                self.assertEqual(create_ref(payload),expected)
            request=factory.return_value.open.call_args.args[0]
            self.assertEqual(request.full_url,"https://api.github.com/repos/wvsever/IceCrisis/git/refs")
            self.assertEqual(request.get_method(),"POST")
            self.assertEqual(json.loads(request.data),body)
            response.read.return_value=b"x"*65537
            self.assertEqual(create_ref(payload),{"status":"uncertain"})
            factory.return_value.open.side_effect=HTTPError("https://api.github.com",422,"private",{},None)
            self.assertEqual(create_ref(payload),{"status":"uncertain"})
            calls=factory.call_count
            self.assertEqual(create_ref(dict(payload,ref="refs/heads/main")),{"status":"uncertain"})
            self.assertEqual(create_ref(dict(payload,operation="delete-ref")),{"status":"uncertain"})
            self.assertEqual(factory.call_count,calls)
        api=ProjectionAPI("wvsever/IceCrisis","a"*30)
        with patch("authority_projection_api.run_worker",return_value={"status":"unavailable"}) as worker:
            with self.assertRaisesRegex(ValueError,"PROJECTION_REF_CREATE_UNCERTAIN"):
                api.call("POST","git/refs",body)
            worker.assert_called_once()
            for method,path,data in (("PATCH","git/refs/heads/main",body),
                                     ("DELETE","git/refs/heads/main",None),
                                     ("POST","git/refs",dict(body,ref="refs/heads/main")),
                                     ("GET","pulls/1",None)):
                with self.assertRaisesRegex(Refused,"INVALID_PROJECTION_TRANSPORT"):
                    api.call(method,path,data)
            self.assertEqual(worker.call_count,1)

    def test_bounded_object_worker_validates_routes_and_exact_responses(self):
        import hashlib
        from unittest.mock import MagicMock
        from urllib.error import HTTPError
        from authority_object_remote import exchange
        raw=b"object fixture"
        sha=hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()
        payload={"token":"a"*30,"repo":"wvsever/IceCrisis","method":"GET",
                 "path":"git/blobs/"+sha,"body":None}
        value={"sha":sha,"size":len(raw),"encoding":"base64",
               "content":base64.b64encode(raw).decode()}
        response=MagicMock()
        response.__enter__.return_value=response
        response.status=200
        with patch("authority_object_remote.opener") as factory:
            factory.return_value.open.return_value=response
            response.read.return_value=json.dumps(value).encode()
            self.assertEqual(exchange(payload),{"status":"ok","value":value})
            req=factory.return_value.open.call_args.args[0]
            self.assertEqual(req.full_url,"https://api.github.com/repos/wvsever/IceCrisis/"+payload["path"])
            self.assertEqual(req.get_method(),"GET")
            for bad in (dict(value,sha="f"*40),dict(value,size=1),
                        dict(value,content=base64.b64encode(b"wrong").decode())):
                response.read.return_value=json.dumps(bad).encode()
                self.assertEqual(exchange(payload),{"status":"unavailable"})
            with patch("authority_object_remote.MAX_BLOB_WIRE",32):
                response.read.return_value=b"x"*33
                self.assertEqual(exchange(payload),{"status":"unavailable"})
                response.read.assert_called_with(33)
            factory.return_value.open.side_effect=HTTPError("https://api.github.com",404,"private",{},None)
            self.assertEqual(exchange(payload),{"status":"not-found"})
            factory.return_value.open.side_effect=None
            calls=factory.call_count
            for bad in (dict(payload,path="git/refs/heads/main"),
                        dict(payload,path="git/blobs/"+sha+"?x=1"),
                        dict(payload,method="POST",path="git/blobs",
                             body={"encoding":"base64","content":value["content"]}),
                        dict(payload,repo="../IceCrisis")):
                self.assertEqual(exchange(bad),{"status":"unavailable"})
            self.assertEqual(factory.call_count,calls)
            response.status=201
            response.read.return_value=json.dumps({"sha":sha}).encode()
            create=dict(payload,method="POST",path="git/blobs",
                        body={"encoding":"base64","content":value["content"]})
            self.assertEqual(exchange(create,allow_write=True),
                             {"status":"ok","value":{"sha":sha}})
            self.assertEqual(factory.return_value.open.call_args.args[0].get_method(),"POST")
            calls=factory.call_count
            self.assertEqual(exchange(dict(create,body={"encoding":"base64","content":"!!!"}),
                                      allow_write=True),{"status":"unavailable"})
            self.assertEqual(exchange(dict(create,path="git/refs"),allow_write=True),
                             {"status":"unavailable"})
            self.assertEqual(factory.call_count,calls)

    def test_bounded_object_worker_preserves_candidate_tree_and_commit_shapes(self):
        from unittest.mock import MagicMock
        from authority_object_remote import exchange
        from publish_candidate import describe
        specs={s["id"]:s for s in json.loads(MANIFEST)["assets"]}
        candidate,_,directory=describe(fixture(),specs)
        base_tree="b"*40
        path=directory+"/candidate.json"
        entry={"path":path,"mode":"100644","type":"blob","sha":"c"*40}
        tree_body={"base_tree":base_tree,"tree":[entry]}
        payload={"token":"a"*30,"repo":"wvsever/IceCrisis","method":"POST",
                 "path":"git/trees","body":tree_body}
        response=MagicMock()
        response.__enter__.return_value=response
        response.status=201
        with patch("authority_object_remote.opener") as factory:
            factory.return_value.open.return_value=response
            response.read.return_value=json.dumps({"sha":"d"*40}).encode()
            self.assertEqual(exchange(payload,allow_write=True),
                             {"status":"ok","value":{"sha":"d"*40}})
            self.assertEqual(json.loads(factory.return_value.open.call_args.args[0].data),tree_body)
            calls=factory.call_count
            for entries in ([dict(entry,path="README.md")],[entry,entry],
                            [entry,dict(entry,path=directory.replace(candidate["id"],"other")+"/candidate.json")]):
                self.assertEqual(exchange(dict(payload,body=dict(tree_body,tree=entries)),
                                          allow_write=True),{"status":"unavailable"})
            self.assertEqual(factory.call_count,calls)
            commit_body={"message":"Submit Arctic Leap candidate "+candidate["id"]+" "+candidate["revision"],
                         "tree":"d"*40,"parents":[MAIN]}
            self.assertEqual(exchange(dict(payload,path="git/commits",body=commit_body),allow_write=True),
                             {"status":"ok","value":{"sha":"d"*40}})
            calls=factory.call_count
            self.assertEqual(exchange(dict(payload,path="git/commits",
                                          body=dict(commit_body,parents=[MAIN,MAIN])),allow_write=True),
                             {"status":"unavailable"})
            self.assertEqual(factory.call_count,calls)
            response.status=200
            get=dict(payload,method="GET",path="git/trees/"+"d"*40,body=None)
            value={"sha":"d"*40,"tree":[dict(entry,path="candidate.json",size=123)],"truncated":False}
            response.read.return_value=json.dumps(value).encode()
            self.assertEqual(exchange(get),{"status":"ok","value":value})
            for invalid in (dict(value,truncated=True),dict(value,sha="e"*40),
                            dict(value,tree=value["tree"]*2)):
                response.read.return_value=json.dumps(invalid).encode()
                self.assertEqual(exchange(get),{"status":"unavailable"})
            commit={"sha":"d"*40,"tree":{"sha":base_tree},"parents":[{"sha":MAIN}]}
            response.read.return_value=json.dumps(commit).encode()
            self.assertEqual(exchange(dict(get,path="git/commits/"+"d"*40)),
                             {"status":"ok","value":commit})

    def test_bounded_object_adapter_deadline_and_no_mutation_retry(self):
        from authority_object_remote import run_object
        from authority_projection_api import ProjectionAPI
        worker=Path(self.tmp.name)/"sleeping-object.py"
        worker.write_text("import sys,time\nsys.stdin.buffer.read()\ntime.sleep(30)\n")
        payload={"token":"a"*30,"repo":"wvsever/IceCrisis","method":"GET",
                 "path":"git/commits/"+MAIN,"body":None}
        started=time.monotonic()
        with patch("authority_object_remote.WORKER",worker):
            self.assertEqual(run_object(payload,0.2),{"status":"unavailable"})
        elapsed=time.monotonic()-started
        self.assertGreaterEqual(elapsed,0.18)
        self.assertLess(elapsed,5)
        print("Isolated bounded immutable object refusal: %.3f ms" % (elapsed*1000))
        read=ReadOnlyAPI("wvsever/IceCrisis","a"*30)
        write=ProjectionAPI("wvsever/IceCrisis","a"*30)
        with patch("authority_object_api.run_object",return_value={"status":"unavailable"}) as remote:
            with self.assertRaisesRegex(Refused,"REMOTE_OBJECT_UNAVAILABLE"):
                read.get(payload["path"])
            self.assertFalse(remote.call_args.kwargs["allow_write"])
            with self.assertRaisesRegex(Refused,"UNAUTHORIZED"):
                read.call("POST","git/blobs",{"encoding":"base64","content":"YQ=="})
            self.assertEqual(remote.call_count,1)
            with self.assertRaisesRegex(Refused,"REMOTE_OBJECT_CREATE_UNCERTAIN"):
                write.call("POST","git/blobs",{"encoding":"base64","content":"YQ=="})
            self.assertEqual(remote.call_count,2)
            self.assertTrue(remote.call_args.kwargs["allow_write"])
        with patch("authority_object_api.run_object",return_value={"status":"not-found"}):
            with self.assertRaisesRegex(ValueError,"HTTP 404"):
                read.get("git/blobs/"+MAIN)

    def test_outbound_worker_deadline_refuses_final_main_check_without_receipt(self):
        import authority as authority_module
        # A real child consumes stdin then stalls. No network or real credential.
        worker=Path(self.tmp.name)/"sleeping-observation.py"
        worker.write_text("import sys,time\nsys.stdin.buffer.read()\ntime.sleep(30)\n")
        payload={"operation":"identity","token":"a"*30}
        started=time.monotonic()
        with patch("authority_remote.WORKER",worker):
            self.assertEqual(run_observation(payload,0.2),{"status":"unavailable"})
        first_elapsed=time.monotonic()-started
        self.assertGreaterEqual(first_elapsed,0.18)
        self.assertLess(first_elapsed,5)
        self.store.change(1,"iceberg","1"*32,b"a"*32,"claim")
        api=ReadOnlyAPI("wvsever/IceCrisis","a"*30)
        reads=0
        def get(path):
            nonlocal reads
            if path=="git/ref/heads/main":
                reads+=1
                if reads==2:
                    return api.call("GET",path)
            return API().get(path)
        self.store.api=api
        with patch.object(api,"get",side_effect=get), \
             patch("authority.lookup",side_effect=lambda api,tree,path: {"manifest":True} if path==authority_module.MANIFEST else None), \
             patch("authority.read_remote",return_value=MANIFEST),patch("authority.check_dependencies"), \
             patch("authority_remote.WORKER",worker),patch("authority_service.REF_DEADLINE_SECONDS",0.2):
            started=time.monotonic()
            with self.assertRaisesRegex(Refused,"REMOTE_REF_UNAVAILABLE"):
                self.store.submit(1,"iceberg","2"*32,b"a"*32,1,MAIN,fixture())
            elapsed=time.monotonic()-started
            self.assertGreaterEqual(elapsed,0.18)
            self.assertLess(elapsed,5)
            self.assertEqual(reads,2)
            with self.assertRaisesRegex(Refused,"REQUEST_NOT_FOUND"):
                self.store.status(1,"2"*32)
            metrics=self.store.telemetry()["writerDiagnostics"]["metrics"]
            self.assertEqual(metrics["mainRefCheckUnderWriter"]["failed"],1)
            self.assertEqual(metrics["mainRefCheckUnderWriter"]["count"],1)
            self.assertEqual(self.store.telemetry()["successes"],0)
            print("Isolated bounded final-ref refusal: %.3f ms" % (elapsed*1000))
        self.store.api=API()
        with patch("authority.lookup",side_effect=lambda api,tree,path: {"manifest":True} if path==authority_module.MANIFEST else None), \
             patch("authority.read_remote",return_value=MANIFEST),patch("authority.check_dependencies"):
            receipt=self.store.submit(1,"iceberg","2"*32,b"a"*32,1,MAIN,fixture())
        self.assertEqual(receipt["status"],"authority-committed")
    def test_stalled_tls_handshake_is_bounded_and_does_not_block_accept(self):
        # Ephemeral test-only key; the HTTPS client verifies its trust and name.
        cert=Path(self.tmp.name)/"tls-cert.pem"
        key=Path(self.tmp.name)/"tls-key.pem"
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes",
                        "-keyout",str(key),"-out",str(cert),"-days","1",
                        "-subj","/CN=localhost","-addext","subjectAltName=DNS:localhost"],
                       check=True,capture_output=True,timeout=20)
        context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.minimum_version=ssl.TLSVersion.TLSv1_2
        context.load_cert_chain(cert,key)
        client_context=ssl.create_default_context(cafile=str(cert))
        with Server(("127.0.0.1",0),self.interface,tls_context=context,
                    handshake_timeout=2) as server:
            thread=threading.Thread(target=server.serve_forever,daemon=True)
            thread.start()
            try:
                with socket.create_connection(("127.0.0.1",server.server_port),timeout=5) as stalled:
                    # No ClientHello. An independent connection must still work.
                    def discover():
                        c=http.client.HTTPSConnection("localhost",server.server_port,
                                                      context=client_context,timeout=5)
                        try:
                            c.request("POST","/v1/discover",body="{}",
                                      headers={"Content-Type":"application/json",
                                               "Authorization":"Bearer test-one"})
                            response=c.getresponse()
                            self.assertEqual(response.status,200)
                            self.assertTrue(json.loads(response.read())["ok"])
                        finally:
                            c.close()
                    discover()
                    # Timeout closes the idle socket, restoring capacity.
                    self.assertEqual(stalled.recv(1),b"")
                    discover()
            finally:
                server.shutdown()
                thread.join(5)

    def test_absolute_ingress_deadline_releases_trickling_connections(self):
        # Both sockets keep making progress inside the 30s inactivity limit.
        with Server(("127.0.0.1",0),self.interface,ingress_timeout=1) as server:
            thread=threading.Thread(target=server.serve_forever,daemon=True)
            thread.start()
            try:
                with (socket.create_connection(("127.0.0.1",server.server_port),timeout=2) as header,
                      socket.create_connection(("127.0.0.1",server.server_port),timeout=2) as body):
                    header.sendall(b"POST /v1/discover HTTP/1.0\r\nX-Trickle: ")
                    body.sendall(b"POST /v1/discover HTTP/1.0\r\n"
                                 b"Content-Type: application/json\r\n"
                                 b"Authorization: Bearer test-one\r\n"
                                 b"Content-Length: 100\r\n\r\n{")
                    with patch.object(self.store,"discover",wraps=self.store.discover) as dispatch:
                        active=[header,body]
                        end=time.monotonic()+5
                        while active and time.monotonic()<end:
                            for connection in active[:]:
                                connection.settimeout(0.1)
                                try:
                                    connection.sendall(b" ")
                                    if not connection.recv(1):
                                        active.remove(connection)
                                except socket.timeout:
                                    pass
                                except (BrokenPipeError,ConnectionResetError):
                                    active.remove(connection)
                        self.assertFalse(active,"trickling sockets exceeded ingress deadline")
                        dispatch.assert_not_called()
                    # Both occupied slots have bounded lifetime.
                    end=time.monotonic()+3
                    while True:
                        c=http.client.HTTPConnection("127.0.0.1",server.server_port,timeout=2)
                        try:
                            c.request("POST","/v1/discover",body="{}",
                                      headers={"Content-Type":"application/json",
                                               "Authorization":"Bearer test-one"})
                            response=c.getresponse()
                            self.assertEqual(response.status,200)
                            self.assertTrue(json.loads(response.read())["ok"])
                            break
                        except (ConnectionResetError,http.client.RemoteDisconnected):
                            if time.monotonic()>=end:
                                raise
                            time.sleep(0.05)
                        finally:
                            c.close()
            finally:
                server.shutdown()
                thread.join(5)

    def test_client_rejects_non_https_and_credentialed_urls(self):
        for endpoint in ("http://example.invalid","https://user@example.invalid","https://example.invalid/?x=y"):
            with self.assertRaisesRegex(Refused,"INVALID_ENDPOINT"):
                invoke(endpoint,"a"*30,"discover",{})

if __name__=="__main__":
    unittest.main()
