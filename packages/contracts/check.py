"""Offline contract checks. Run from any directory with Python + PyYAML + openapi-spec-validator."""
from pathlib import Path
import re
import json
import sys
import yaml
from openapi_spec_validator import validate
from jsonschema import Draft202012Validator

base = Path(__file__).resolve().parent
spec = yaml.safe_load((base / 'openapi.yaml').read_text(encoding='utf-8-sig'))
validate(spec)
paths = spec['paths']
resources = (base.parents[1] / 'apps/web-admin/src/api/commerce.ts').read_text(encoding='utf-8-sig')
names = re.findall(r"'([\w-]+)'", resources.split('const resources = [')[1].split(']')[0])
for name in names:
    url = '/api/v1/shops/{shopId}/' + name
    assert 'get' in paths[url] and 'get' in paths[url+'/{recordId}'], name
actions = {'orders':'pay cancel fulfill refund','refunds':'receive','purchase-tasks':'receive',
           'approvals':'approve reject execute reconcile','inspections':'run','notices':'read'}
for name, commands in actions.items():
    for command in commands.split():
        assert 'post' in paths[f'/api/v1/shops/{{shopId}}/{name}/{{recordId}}/actions/{command}']
operations = [v for entry in paths.values() for k,v in entry.items() if k in ('get','post','patch')]
assert len({op['operationId'] for op in operations}) == len(operations)
assert sum(len(set(entry) & {'get','post','patch'}) for url,entry in paths.items() if url.startswith('/api/v2/')) == 6
event_names = set(re.findall(r"^  '([\w.]+)':", (base/'events.ts').read_text(), re.M))
schemas = spec['components']['schemas']
assert event_names == {item['properties']['type']['const'] for item in schemas['RunEvent']['oneOf']}
examples = json.loads((base/'examples.json').read_text(encoding='utf-8-sig'))
for filename in sys.argv[1:]:
    examples.extend(json.loads(Path(filename).read_text(encoding='utf-8-sig')))
for sample in examples:
    if 'schema' in sample:
        schema = schemas[sample['schema']]
    else:
        op = next(o for o in operations if o['operationId'] == sample['operationId'])
        target = op['requestBody'] if sample['side']=='request' else op['responses'][str(sample['side'])]
        schema = target['content']['application/json']['schema']
    check = Draft202012Validator({'components':spec['components'], **schema})
    assert check.is_valid(sample['value']) != sample.get('invalid',False), (sample,list(check.iter_errors(sample['value']))[:1])
print(f'{len(operations)} operations, {len(names)} resources, {len(event_names)} events, {len(examples)} examples OK')
