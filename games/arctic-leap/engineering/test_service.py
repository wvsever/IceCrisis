import io
import json
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from ledger import Ledger
from service import EngineeringService, ROUTE, token_digest
from test_discovery import Fake

class ServiceTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        p=Path(tmp.name)/"engineering.db"
        Ledger.provision(p)
        self.now=100
        self.ledger=Ledger(p,lambda:self.now)
        self.calls=0
        self.unavailable=False
        self.secrets={"a":"a"*64,"b":"b"*64}
        self.policy={62:dict(scope=["games/arctic-leap/factory/readiness.py"],
                             priority=10,dependencies=[])}
        def api():
            self.calls+=1
            if self.unavailable:
                raise RuntimeError("private upstream error")
            return Fake()
        self.svc=EngineeringService(self.ledger,{k:token_digest(v) for k,v in self.secrets.items()},
                                    self.policy,api)

    def call(self, agent, value, **env):
        body=value if isinstance(value,bytes) else json.dumps(value).encode()
        context={"wsgi.url_scheme":"https","PATH_INFO":ROUTE,"REQUEST_METHOD":"POST",
                 "HTTP_AUTHORIZATION":"Bearer "+self.secrets.get(agent,"f"*64),
                 "CONTENT_TYPE":"application/json","CONTENT_LENGTH":str(len(body)),
                 "wsgi.input":io.BytesIO(body)}
        context.update(env)
        status=[]
        response=self.svc(context,lambda s,h:status.append(int(s.split()[0])))
        return status[0],json.loads(b"".join(response))

    def test_authentication_and_forged_snapshot(self):
        claim={"action":"claim","request":"x","ttl":10}
        self.assertEqual(self.call("unknown",claim)[0],401)
        self.assertEqual(self.call("a",claim,**{"wsgi.url_scheme":"http"})[0],403)
        self.assertEqual(self.call("a",dict(claim,session="b"))[0],400)
        self.assertEqual(self.call("a",dict(claim,snapshot={"complete":True}))[0],400)
        self.assertEqual(self.calls,0)
        self.assertEqual(self.call("a",claim)[1]["issue"],62)

    def test_replay_survives_discovery_failure_and_expiry(self):
        claim={"action":"claim","request":"x","ttl":10}
        status,first=self.call("a",claim)
        self.assertEqual(status,200)
        self.now=111
        self.unavailable=True
        status,replay=self.call("a",claim)
        self.assertEqual(status,200)
        self.assertEqual(replay,dict(first,replayed=True))
        self.assertEqual(self.calls,1)
        self.assertEqual(self.call("a",dict(claim,ttl=20))[0],409)
        self.assertEqual(self.call("b",claim)[0],503)
        self.unavailable=False
        self.assertEqual(self.call("b",claim)[1]["fence"],2)
        release={"action":"release","request":"release","issue":62,"fence":1}
        self.assertEqual(self.call("a",release)[0],409)

    def test_session_binding_and_renew_release(self):
        self.call("a",{"action":"claim","request":"x","ttl":10})
        renew={"action":"renew","request":"renew","issue":62,"fence":1,"ttl":20}
        self.assertEqual(self.call("b",renew)[0],409)
        self.assertEqual(self.call("a",renew)[1]["expiresAt"],120)
        release={"action":"release","request":"release","issue":62,"fence":1}
        self.assertEqual(self.call("a",release)[1]["status"],"released")
        self.assertTrue(self.call("a",release)[1]["replayed"])
        self.assertEqual(self.call("b",{"action":"claim","request":"x","ttl":10})[1]["fence"],2)

    def test_concurrent_same_request_and_changed_snapshot(self):
        claim={"action":"claim","request":"x","ttl":10}
        with ThreadPoolExecutor(max_workers=2) as pool:
            outcomes=list(pool.map(lambda _:self.call("a",claim),range(2)))
        self.assertEqual([x[0] for x in outcomes],[200,200])
        self.assertEqual(sum(bool(x[1].get("replayed")) for x in outcomes),1)
        self.assertEqual(self.ledger.telemetry()["decisions"],{"claimed":1})
        # Exercise transaction replay directly with different server evidence.
        replay=self.ledger.operate("a","x","claim",ttl=10,snapshot={"different":True},
                                   service_request=True)
        self.assertTrue(replay["replayed"])

    def test_strict_input_and_bounded_admission(self):
        self.assertEqual(self.call("a",b'{"action":"claim","action":"release"}')[0],400)
        self.assertEqual(self.call("a",b"x"*4097)[0],400)
        self.assertEqual(self.call("a",b"{}",CONTENT_LENGTH="3")[0],400)
        self.assertEqual(self.call("a",{"action":"register","request":"x"})[0],400)
        self.assertEqual(self.calls,0)
        for _ in range(4):
            self.assertTrue(self.svc.slots.acquire(blocking=False))
        try:
            self.assertEqual(self.call("a",{"action":"claim","request":"x","ttl":10})[0],503)
        finally:
            for _ in range(4):
                self.svc.slots.release()

    def test_client_refuses_insecure_endpoint_before_network(self):
        from client import operate
        for url in ("http://example.org"+ROUTE,"https://a@example.org"+ROUTE,
                    "https://example.org"+ROUTE+"?token=x"):
            with self.assertRaisesRegex(ValueError,"INVALID_ENDPOINT"):
                operate(url,"a"*64,{})

if __name__=="__main__":
    unittest.main()
