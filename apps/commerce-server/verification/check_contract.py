"""Local positive and negative examples for the live Java HTTP contract."""
from contract import spec
from jsonschema import Draft202012Validator

operations = {item["operationId"]: item for path in spec["paths"].values() for item in path.values()}

def check(name, value, valid, response=None):
    op = operations[name]
    payload = op["responses"][response] if response else op["requestBody"]
    schema = payload["content"]["application/json"]["schema"]
    validator = Draft202012Validator(dict(schema, components=spec["components"]))
    assert validator.is_valid(value) is valid, name

check("changeCustomer", {"version":1,"status":"INACTIVE"}, True)
check("changeCustomer", {"version":1,"status":"PAUSED"}, False)
check("schedulePurchase", {"version":1,"expectedDate":None}, True)
check("schedulePurchase", {"version":1,"quantity":300}, False)
check("retryDelivery", {"version":10}, False)
check("createApprovals", {"kind":"restock","after":5,"targetId":"i"}, True)
check("createApprovals", {"kind":"restock","after":"5.5","targetId":"i"}, False)
check("getCustomers", {"id":"customer","contact":"private"}, False, "200")
check("getOrders", {"id":"order","items":[],"currency":"CNY","status":"PAID","payableAmount":"1.00"}, False,"200")
check("getPurchaseTasks", {"id":"purchase"}, False, "200")
check("listDeliveryFailures", {"items":[{"id":"evt","recipient":"person"}],"total":1,"page":1,"pageSize":20},False,"200")
shop = {"id":"shop","name":"Tea","code":"tea","role":"ads","timezone":"Asia/Shanghai","currency":"CNY"}
check("listAuthorizedShops", [shop], False, "200")
check("listAuthorizedShops", [dict(shop,canApprove=False)], True, "200")
check("listAuthorizedShops", [dict(shop,canApprove="false")], False, "200")
failure = dict(code="FORBIDDEN",message="FORBIDDEN",requestId="trace",retryable=False)
check("listAuthorizedShops",failure,True,"default")
for key in failure:
    check("listAuthorizedShops",{k:v for k,v in failure.items() if k!=key},False,"default")
print("PASS 19 contract examples")
