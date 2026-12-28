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
schemas["Error"]=obj({"code":string,"message":string,"requestId":string,"retryable":{"type":"boolean"}},"code message requestId retryable")
order_amount={"type":"string","pattern":"^[0-9]{1,17}([.][0-9]{1,2})?$"}
schemas["Order"]=obj({"id":string,"status":string,"payableAmount":order_amount,"currency":string,
                      "items":{"type":"array","items":ref("Record")}},"id status payableAmount currency items")
schemas["NewOrder"]=obj({"customerId":string,"promotionId":string,"items":{"type":"array","minItems":1,"maxItems":100,
        "items":obj({"skuId":string,"quantity":qty},"skuId quantity")}},"customerId items")
member_role={"enum":["admin","operator","inventory","finance","ads"]}
approval={"type":"boolean","description":"Explicitly allow restock decisions for inventory or budget decisions for ads. No self-review."}
member_fields={"role":member_role,"canApprove":approval}
schemas["NewMember"]={**obj({"userId":string,**member_fields},"userId role"),"additionalProperties":False}
schemas["ChangeMember"]={**obj({"active":{"type":"boolean"},"version":qty,**member_fields},"role active version"),"additionalProperties":False}
schemas["Member"]=obj({"id":string,"active":{"type":"boolean"},"version":qty,**member_fields},"id role active version")
schemas["ReceivingWork"]={**obj({
    "id":string,"status":{"enum":["WAREHOUSE_CHECK","AWAITING_RETURN","RECEIVED"]},
    "skuId":string,"warehouseId":string,"version":qty,"quantity":qty,
    "receivedAt":{"type":["string","null"]},"saleable":{"type":["integer","null"],"minimum":0}},
    "id version status skuId warehouseId quantity receivedAt saleable"),"additionalProperties":False}
schemas["RefundView"]={"oneOf":[ref("ReceivingWork"),obj({"id":string,"amount":order_amount,"orderId":string},"id amount orderId")]}
schemas["CustomerEdit"]={**obj({"name":string,"contact":string,"status":{"enum":["ACTIVE","INACTIVE"]},"version":qty},"version"),"additionalProperties":False,"minProperties":2}
schemas["DeliveryEdit"]={**obj({"expectedDate":{"type":["string","null"],"format":"date"},"version":qty},"version expectedDate"),"additionalProperties":False}
schemas["PriceEntry"]={**obj({"version":qty,"price":amount,"cost":{"type":["string","null"]},"recordedAt":string,
                              "source":{"enum":["BASELINE","INSERT","UPDATE"]}},"version price recordedAt source"),"additionalProperties":False}
schemas["PriceHistory"]=obj({"items":{"type":"array","items":ref("PriceEntry")},
                     **{k:{"type":"integer"} for k in ("total","page","pageSize")}},"items page pageSize total")
schemas["StockAdvice"]=obj({"id":string,"skuId":string,
    **{k:{"type":"integer","minimum":0} for k in ("available","units","timely","uncertain","late")},
    "daily":{"type":"number","minimum":0},"coverage":{"type":["number","null"]},
    "suggested":{"type":["integer","null"],"minimum":0},
    "risk":{"enum":["NO_SALES","LEAD_REQUIRED","COVERED","OUT_OF_STOCK","SHORTAGE"]}},
    "id skuId available units daily coverage timely uncertain late suggested risk")
date={"type":"string","format":"date"}
period=obj({"start":date,"endExclusive":date},"start endExclusive")
decimal={"type":"string","pattern":"^-?[0-9]+([.][0-9]+)?$"}
optional_decimal={**decimal,"type":["string","null"]}
totals={"gmv":decimal,"revenue":decimal,"expense":decimal,"spend":decimal,
        "profit":optional_decimal,"margin":optional_decimal,"cost":optional_decimal}
fields=" ".join(totals)
schemas["SalesTotals"]=obj({**totals,"reason":{"enum":["RESTRICTED","MISSING_COST","NONPOSITIVE_REVENUE"]}},fields)
schemas["SalesDay"]={"allOf":[ref("SalesTotals"),obj({"date":date},"date")]}
schemas["Sales"]=obj({"interval":period,"comparison":period,"asOf":date,"timezone":string,
    "currency":{"const":"CNY"},"dataAsOf":{"type":"string","format":"date-time"},
    "dataVersion":{"type":"string","pattern":"^[a-f0-9]{64}$"},"metricVersion":string,
    "integrity":{"enum":["COMPLETE","MISSING_COST","RESTRICTED"]},
    "operations":obj({"pending":{"type":"integer","minimum":0}},"pending"),
    "daily":{"type":"array","items":ref("SalesDay"),"minItems":14,"maxItems":28},"current":ref("SalesTotals"),"previous":ref("SalesTotals")},
    "interval comparison asOf timezone currency dataAsOf dataVersion metricVersion integrity operations daily current previous")
schemas["RecoveryRequest"]={**obj({"version":qty,"reason":{"type":"string","minLength":1,"maxLength":512}},"version reason"),"additionalProperties":False}
schemas["DeliveryFailure"]={**obj({"id":string,"orderId":string,"version":qty,"attempts":{"const":10},
   "readyAt":{"type":"string","format":"date-time"},"consumed":{"type":"boolean"}},"id orderId version attempts readyAt consumed"),"additionalProperties":False}
schemas["RecoveryResult"]={**obj({"id":string,"orderId":string,"version":qty,"reason":string,
   "status":{"enum":["QUEUED","RECONCILED"]}},"id orderId version reason status"),"additionalProperties":False}
schemas["NewApproval"]= {"oneOf":[
    {**obj({"kind":{"const":kind},"targetId":string,"after":value,"description":string},
           "kind targetId after"),"additionalProperties":False}
    for kind,value in [("restock",{"oneOf":[qty,{"type":"string","pattern":"^([1-9][0-9]{0,8}|1000000000)$"}]}),
                       ("budget",{"oneOf":[amount,{"type":"number","exclusiveMinimum":0,"maximum":999999999999.99}]})]]}
schemas["Customer"]=obj({"id":string,"version":qty,"name":string,"contact":{"enum":[None,"***"]},
    "status":{"enum":["ACTIVE","INACTIVE"]},"orders":{"type":"integer","minimum":0},"amount":string},"id version name status")
schemas["PurchaseTask"]=obj({"id":string,"version":qty,"inventoryId":string,"approvalId":string,
    "quantity":qty,"status":{"enum":["PENDING","RECEIVED"]},"expectedDate":{"type":["string","null"],"format":"date"}},
    "id version inventoryId approvalId quantity status expectedDate")
schemas["OrderLine"]=obj({"id":string,"skuId":string,"quantity":qty,"price":amount,
    "refunded":{"type":"integer","minimum":0},"fulfillable":{"type":"integer","minimum":0},"amount":string},
    "id skuId quantity price refunded fulfillable amount")
schemas["OrderDetail"]={"allOf":[ref("Order"),obj({
    "items":{"type":"array","minItems":1,"items":ref("OrderLine")},
    "refunds":{"type":"array","items":obj({"id":string,"itemId":string,"quantity":qty,"amount":string,"status":string},
                                             "id itemId quantity amount status")}},"refunds")]}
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
    elif op=="listAuthorizedShops":
        result={"type":"array","items":obj(
            {**{k:string for k in "id name code timezone currency".split()},**member_fields},
            "id name code timezone currency role canApprove")}
    elif op in ("listPlatformTenants","listEligibleTenantMembers","listPlatformShops","inventoryRisk"):
        result={"type":"array","items":{"type":"object"}}
    elif op.startswith("list"):
        result=ref("Page")
        params.extend({"name":k,"in":"query","schema":{"type":"integer","minimum":1}} for k in ["page","pageSize"])
    elif op in ("createOrders","getOrders"):
        result=ref("Order")
    elif "/metrics/" in path:
        result={"type":"object"}
    if op in ("getMembers","createMembers","updateMembers"):
        result=ref("Member")
    elif op in ("getRefunds","receiveRefunds"):
        result=ref("RefundView")
    elif op in ("listRefunds","listMembers"):
        item=ref("RefundView" if op=="listRefunds" else "Member")
        result={"allOf":[ref("Page"),obj({"items":{"type":"array","items":item}})]}
    if op=="getOrders":
        result=ref("OrderDetail")
    if op in ("getCustomers","newCustomer","changeCustomer"):
        result=ref("Customer")
    if op in ("getPurchaseTasks","receivePurchaseTasks","schedulePurchase"):
        result=ref("PurchaseTask")
    if op in ("listCustomers","listPurchaseTasks"):
        item=ref("Customer" if op=="listCustomers" else "PurchaseTask")
        result={"allOf":[ref("Page"),obj({"items":{"type":"array","items":item}})]}
    if op=="listDeliveryFailures":
        result={"allOf":[ref("Page"),obj({"items":{"type":"array","items":ref("DeliveryFailure")}})]}
    if op=="retryDelivery":
        result=ref("RecoveryResult")
    if op=="getSalesMetrics":
        result=ref("Sales")
    if op=="inventoryRisk":
        result={"type":"array","items":ref("StockAdvice")}
        params.extend({"name":name,"in":"query","schema":{"type":"integer","minimum":minimum,"maximum":365}}
                      for name,minimum in [("leadDays",1),("safetyDays",0)])
    if op=="listSkuPrices":
        result=ref("PriceHistory")
    success={"description":"OK"}
    if code!="204":
        success["content"]=media(result)
    record={"operationId":op,"parameters":params,
            "security":[] if is_login or path.endswith("/session") else [{"session":[]}],
            "responses":{code:success,"default":{"description":"Business or authentication failure","content":media(ref("Error"))}}}
    if op in ("listRefunds","getRefunds","receiveRefunds"):
        record["description"]="Inventory receives ReceivingWork only. Inventory list filters: status, page, pageSize. Only admin and inventory may receive."
    if is_login:
        record["requestBody"]={"required":True,"content":{"application/x-www-form-urlencoded":{"schema":
            obj({"username":string,"password":{"type":"string","format":"password"}},"username password")}}}
    elif needs_key:
        inputs={
          "retryDelivery":ref("RecoveryRequest"),
          "changeCustomer":ref("CustomerEdit"),
          "schedulePurchase":ref("DeliveryEdit"),
          "createMembers":ref("NewMember"),
          "updateMembers":ref("ChangeMember"),
          "createOrders":ref("NewOrder"),
          "createPlatformShop":obj({k:string for k in "name code initialAdminUserId timezone currency".split()},"name code initialAdminUserId"),
          "createImports":obj({"csv":string},"csv"),
          "refundOrders":obj({"quantity":qty,"description":string,"itemId":string,"version":qty},"version quantity description"),
          "receiveRefunds":obj({"condition":{"enum":["SALEABLE","DAMAGED","MIXED"]},"saleable":qty,"version":qty},"version condition"),
          "createApprovals":ref("NewApproval")}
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
add("changeCustomer","PATCH","/api/v1/shops/{shopId}/customers/{recordId}")
add("schedulePurchase","PATCH","/api/v1/shops/{shopId}/purchase-tasks/{recordId}")
add("listSkuPrices","GET","/api/v1/shops/{shopId}/skus/{recordId}/prices")
add("listDeliveryFailures","GET","/api/v1/shops/{shopId}/delivery-failures")
add("retryDelivery","POST","/api/v1/shops/{shopId}/delivery-failures/{recordId}/actions/retry")
assert sum(map(len,spec["paths"].values()))==86
if __name__=="__main__":
    from openapi_spec_validator import validate
    validate(spec)
    (repo/"packages/contracts/commerce.openapi.yaml").write_text(yaml.safe_dump(json.loads(json.dumps(spec)),sort_keys=False),encoding="utf-8",newline="\n")
    print("Validated 86 operations")
