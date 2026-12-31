import copy
import importlib.util
import json
import re
import unittest

from af_contracts import build, canonical, schema
from af_contracts.catalogue import check_catalogue
from af_contracts.descriptor import check_descriptor
from af_contracts.errors import ContractError
from af_contracts.receipts import check_source_receipt, check_stage_receipt, load_source_receipts
from af_contracts.repository import check_qualification
from af_contracts.stages import check_registry

from .support import CONTRACTS, FACTORY, FIXTURES, apply_case, fixture, invalid_cases

CHECKS = {
    "asset": check_descriptor, "scene": check_descriptor, "source-receipt": check_source_receipt,
    "stage-receipt": check_stage_receipt, "registry": check_registry, "catalogue": check_catalogue,
    "model": check_descriptor, "engine-module": check_descriptor, "qualification": check_qualification,
}
VALID = sorted(path.stem for path in (FIXTURES / "valid").glob("*.json"))


def kind_of(name: str) -> str:
    return next(kind for kind in schema.KINDS if name == kind or name.startswith(kind + "-"))


class Fixtures(unittest.TestCase):
    def test_valid(self):
        self.assertEqual({kind_of(name) for name in VALID}, set(schema.KINDS))
        for name in VALID:
            with self.subTest(name):
                CHECKS[kind_of(name)](fixture(name))

    def test_invalid(self):
        for case in invalid_cases():
            with self.subTest(case["name"]):
                with self.assertRaises(ContractError) as caught:
                    CHECKS[kind_of(case["base"])](apply_case(case))
                self.assertIn(case["expect"], str(caught.exception))

    def test_non_objects(self):
        for check in CHECKS.values():
            for value in (None, [], "x", 1, True):
                with self.assertRaises(ContractError):
                    check(value)


class SchemaAgreement(unittest.TestCase):
    """The schema files, read by an independent validator, must agree with the code."""

    def test_with_jsonschema(self):
        if importlib.util.find_spec("jsonschema") is None:
            self.skipTest("jsonschema is not installed; schemas were NOT cross-checked with an independent validator")
        import jsonschema

        def ecma_pattern(validator, pattern, value, _schema):
            # JSON Schema patterns are ECMAScript, where "$" does not match before a final newline.
            if isinstance(value, str) and not re.search(re.sub(r"\$$", r"\\Z", pattern), value):
                yield jsonschema.ValidationError(f"{value!r} does not match {pattern}")

        dialect = jsonschema.validators.extend(jsonschema.Draft202012Validator, {"pattern": ecma_pattern})
        validators = {}
        for kind in schema.KINDS:
            document = json.loads((CONTRACTS / "schemas" / f"{kind}.schema.json").read_text(encoding="utf-8"))
            dialect.check_schema(document)
            validators[kind] = dialect(document)
        for name in VALID:
            with self.subTest(name):
                validators[kind_of(name)].validate(fixture(name))
        for case in invalid_cases():
            with self.subTest(case["name"]):
                accepted = validators[kind_of(case["base"])].is_valid(apply_case(case))
                self.assertEqual("accepts" if accepted else "rejects", case["schema"])


class SchemaEvaluator(unittest.TestCase):
    def test_every_object_is_closed_or_deliberately_open(self):
        open_objects = []

        def visit(node, where):
            if isinstance(node, dict):
                if node.get("type") == "object" and node.get("additionalProperties") is not False:
                    open_objects.append(where)
                for key, value in node.items():
                    visit(value, f"{where}/{key}")
            elif isinstance(node, list):
                for index, value in enumerate(node):
                    visit(value, f"{where}/{index}")

        for kind in schema.KINDS:
            visit(schema.load_schema(kind), kind)
        self.assertEqual(sorted(open_objects), [
            "asset/properties/build/properties/configuration",
            "registry/properties/stageReceipts/items",
            "scene/properties/lightingProfiles/items/properties/sky/properties/parameters",
        ])

    def test_unsupported_keyword_is_an_error(self):
        rule = {"type": "string", "format": "date"}
        with self.assertRaisesRegex(ContractError, "unsupported keywords"):
            schema.check("x", rule, rule, "$")


class StageClaims(unittest.TestCase):
    def test_descriptor_with_its_receipt(self):
        receipt = fixture("stage-receipt")
        scene = {**fixture("scene"), "stage": "TST", "stageReceipt": receipt["receiptId"]}
        check_descriptor(scene, receipt)
        with self.assertRaisesRegex(ContractError, "does not cover"):
            check_descriptor({**scene, "stageReceipt": "sr-" + "0" * 32}, receipt)

    def test_receipt_for_another_revision(self):
        receipt = fixture("stage-receipt")
        other = copy.deepcopy(fixture("asset"))
        other.update(stage="TST", stageReceipt=receipt["receiptId"])
        with self.assertRaisesRegex(ContractError, "does not cover"):
            check_descriptor(other, receipt)

    def test_prd_never_passes(self):
        receipt = fixture("stage-receipt")
        scene = {**fixture("scene"), "stage": "PRD", "stageReceipt": receipt["receiptId"]}
        with self.assertRaisesRegex(ContractError, "no production authority"):
            check_descriptor(scene, receipt)


class RepositoryDocuments(unittest.TestCase):
    def test_registry_holds_no_arctic_factory_revision(self):
        registry = canonical.read_json(CONTRACTS / "registry.json")
        check_registry(registry)
        self.assertEqual([entry for entry in registry["entries"] if entry["assetId"].startswith("AF-")], [])

    def test_catalogue_matches_the_plan(self):
        catalogue = canonical.read_json(CONTRACTS / "catalogue.json")
        check_catalogue(catalogue)
        planned = {(entry["category"], entry["id"]) for entry in catalogue["entries"]}
        text = (FACTORY / "docs" / "catalogue.md").read_text(encoding="utf-8")
        rows = re.findall(r"^\| (AF-\d\d) \|[^|]*\| (AF-[A-Z]+-\d{3}) \|", text, re.MULTILINE)
        self.assertEqual(planned, set(rows))
        interfaces = (CONTRACTS / "INTERFACES.md").read_text(encoding="utf-8")
        named = set(re.findall(r"^\| (AF-[A-Z]+-\d{3}) \|", interfaces, re.MULTILINE))
        self.assertTrue(named)
        self.assertLessEqual(named, {entry["id"] for entry in catalogue["entries"]})

    def test_source_receipts(self):
        receipts = load_source_receipts(FACTORY / "sources" / "receipts")
        self.assertIn("SRC-AF-SYNTHETIC-TERRAIN-001", receipts)
        for receipt in receipts.values():
            build.source_reference(receipt)


if __name__ == "__main__":
    unittest.main()
