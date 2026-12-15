"""Export only the backend operations, without modifying the browser-demo YAML."""
import json
import re
from pathlib import Path
import yaml

repo=Path(__file__).resolve().parents[3]
spec={"openapi":"3.1.0","info":{"title":"Xury Commerce HTTP","version":"0.1.0"},"paths":{},
      "components":{"securitySchemes":{"session":{"type":"apiKey","in":"cookie","name":"SESSION"}},"schemas":{}}}
schemas=spec["components"]["schemas"]
string={"type":"string"}
qty={"type":"integer","minimum":1,"maximum":1000000000}
amount={"type":"string","pattern":"^[0-9]{1,12}([.][0-9]{1,2})?$"}
def obj(fields,required=""):
    schema={"type":"object","properties":fields}
    if required:
        schema["required"]=required.split()
    return schema
def ref(name):
    return {"$ref":"#/components/schemas/"+name}
def media(schema):
    return {"application/json":{"schema":schema}}
schemas["Record"]=obj({"id":string,"version":{"type":"integer"}},"id")
schemas["Page"]=obj({"items":{"type":"array","items":ref("Record")},
                     **{k:{"type":"integer"} for k in ("total","page","pageSize")}},"items page pageSize total")
schemas["Error"]=obj({"code":string,"message":string,"requestId":string,"retryable":{"type":"boolean"}},"code message")
schemas["Order"]=obj({"id":string,"status":string,"payableAmount":amount,"currency":string,
                      "items":{"type":"array","items":ref("Record")}},"id status payableAmount currency items")
schemas["NewOrder"]=obj({"customerId":string,"promotionId":string,"items":{"type":"array","minItems":1,"maxItems":100,
        "items":obj({"skuId":string,"quantity":qty},"skuId quantity")}},"customerId items")
def param(name,where="header"):
    return {"name":name,"in":where,"required":True,"schema":string}
def add(op,method,path):
    method=method.lower()
    needs_key=method!="get" and "/auth/" not in path
    is_login=path.endswith("/login")
    code="204" if is_login or path.endswith("/logout") else "201" if method=="post" and "/actions/" not in path else "200"
    params=[param(key,"path") for key in re.findall(r"{(\w+)}",path)]
    if method!="get":
        params.append(param("X-CSRF-TOKEN"))
    if needs_key:
        params.append(param("Idempotency-Key"))
    result=ref("Record")
    if path.endswith("/session"):
        result=obj({"user":string,"csrf":string},"user csrf")
    elif op in ("listPlatformTenants","listEligibleTenantMembers","listPlatformShops","listAuthorizedShops","inventoryRisk"):
        result={"type":"array","items":{"type":"object"}}
    elif op.startswith("list"):
        result=ref("Page")
        params.extend({"name":k,"in":"query","schema":{"type":"integer","minimum":1}} for k in ["page","pageSize"])
    elif op in ("createOrders","getOrders"):
        result=ref("Order")
    elif "/metrics/" in path:
        result={"type":"object"}
    success={"description":"OK"}
    if code!="204":
        success["content"]=media(result)
    record={"operationId":op,"parameters":params,
            "security":[] if is_login or path.endswith("/session") else [{"session":[]}],
            "responses":{code:success,"default":{"description":"Business or authentication failure","content":media(ref("Error"))}}}
    if is_login:
        record["requestBody"]={"required":True,"content":{"application/x-www-form-urlencoded":{"schema":
            obj({"username":string,"password":{"type":"string","format":"password"}},"username password")}}}
    elif needs_key:
        inputs={
          "createOrders":ref("NewOrder"),
          "createPlatformShop":obj({k:string for k in "name code initialAdminUserId timezone currency".split()},"name code initialAdminUserId"),
          "createImports":obj({"csv":string},"csv"),
          "refundOrders":obj({"quantity":qty,"description":string,"itemId":string,"version":qty},"version quantity description"),
          "receiveRefunds":obj({"condition":{"enum":["SALEABLE","DAMAGED","MIXED"]},"saleable":qty,"version":qty},"version condition"),
          "createApprovals":obj({"kind":{"enum":["budget","restock"]},"targetId":string,"after":amount},"kind targetId after")}
        default=obj({"version":qty},"version") if method=="patch" or ("/actions/" in path and op not in ("reconcileApprovals","readNotices")) else {"type":"object"}
        record["requestBody"]={"required":True,"content":media(inputs.get(op,default))}
    spec["paths"].setdefault(path,{})[method]=record

for line in (repo/"docs/backend/API-MAP.md").read_text(encoding="utf-8").splitlines():
    if line.startswith("## 排除"):
        break
    m=re.match(r"\| (\w+) \| (\w+) \| `([^`]+)`",line)
    if m:
        operation,method,path=m.groups()
        add({"loginDemo":"login","logoutDemo":"logout"}.get(operation,operation),method,path.replace("S/","/api/v1/shops/{shopId}/"))
add("newCustomer","POST","/api/v1/shops/{shopId}/customers")
add("adMetrics","GET","/api/v1/shops/{shopId}/metrics/ads")
add("inventoryRisk","GET","/api/v1/shops/{shopId}/metrics/inventory-risk")
assert sum(map(len,spec["paths"].values()))==81
if __name__=="__main__":
    from openapi_spec_validator import validate
    validate(spec)
    (repo/"packages/contracts/commerce.openapi.yaml").write_text(yaml.safe_dump(json.loads(json.dumps(spec)),sort_keys=False),encoding="utf-8")
    print("Validated 81 operations")
