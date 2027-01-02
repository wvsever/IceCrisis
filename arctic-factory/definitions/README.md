# Declarative definitions

YAML says what a structure looks like, Python how it is built. Every `.yaml` file below this folder is read by [`definitions.py`](../producer/af_producer/structures/definitions.py); the folder a file is in means nothing, its `id` does. The [specification](../docs/structure-definitions.md) has the rules, [`structure-definition.schema.json`](structure-definition.schema.json) the frame of a file. What `parameters`, `materials` and `components` may hold is declared by the generator. Run from `producer/`, with the Python of [`setup_cloud.sh`](../setup_cloud.sh):

```
python -m af_producer.structures.definitions generators [NAME]     # what there is to set, as JSON Schema
python -m af_producer.structures.definitions check                 # resolve everything
python -m af_producer.structures.definitions list [--asset AF-HOUSE-001]
python -m af_producer.structures.definitions show ID               # one design with all its values
python -m af_producer.structures.definitions dependents ID-OR-FILE # the parts that a base, style, assembly or finish goes into
python ../scenes/preview_structures.py --out DIR --part PART_NAME  # pictures
```

Keep generated meshes, textures, screenshots and caches outside this folder.
