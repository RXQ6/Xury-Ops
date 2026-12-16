"""Exercise every in-scope demo route over HTTP and compare with the frozen route manifest."""
from smoke import Client, p, u, s, shop, cat, product, sku, user, order
import json
import re
import uuid
from pathlib import Path
from urllib.request import Request
from urllib.error import HTTPError

routes = {}
for line in Path("../../docs/backend/API-MAP.md").read_text(encoding="utf-8").splitlines():
    if line.startswith("## 排除"):
        break
    match=re.match(r"\| (\w+) \| (\w+) \| `([^`]+)`",line)
    if match:
        op,method,path=match.groups()
        routes[op]=(method,path.replace("S/","/api/v1/shops/{shopId}/"))
assert len(routes)==78
from smoke import base,evidence
seen=set()
from contract import spec
from jsonschema import Draft202012Validator
def verify(method,path,status,doc,body=None):
    target="/api/v1"+path.split("?")[0]
    matched=[(k,v) for k,v in spec["paths"].items() if method.lower() in v and re.fullmatch(re.sub(r"{\w+}",r"[^/]+",k),target)]
    assert len(matched)==1,target
    record=matched[0][1][method.lower()]
    if body is not None:
        request=record["requestBody"]["content"]["application/json"]["schema"]
        Draft202012Validator(dict(request,components=spec["components"])).validate(body)
    schema=record["responses"][str(status)].get("content",{}).get("application/json",{}).get("schema")
    if schema:
        Draft202012Validator(dict(schema,components=spec["components"])).validate(doc)
    op=record["operationId"]
    seen.add({"login":"loginDemo","logout":"logoutDemo"}.get(op,op))
def run(client,path,body=None,verb=None):
    verb=verb or ("GET" if body is None else "POST")
    key=uuid.uuid4().hex

    headers={"X-CSRF-TOKEN":client.csrf,"Idempotency-Key":key,"Content-Type":"application/json"}
    try:
        req=Request(base+path,None if body is None else json.dumps(body).encode(),headers,method=verb)
        with client.browser.open(req,timeout=10) as response:
            doc=json.loads(response.read() or b"{}")
        verify(verb,path,response.status,doc,body)
        return doc
    except HTTPError as e:
        raise RuntimeError((verb,path,e.code,e.read()[:250])) from e

for call in evidence:
    verify(*call)
for route in ["","/demo/members","/demo/shops"]:
    run(p,"/platform/tenants"+route)
run(u,"/shops")
def post(resource,**fields):
    return run(u,s+resource,fields)
def patch(resource,entry,**fields):
    return run(u,s+resource+"/"+entry["id"],dict(version=entry["version"],**fields),"PATCH")
for name,entry in [("categories",cat),("products",product),("skus",sku)]:
    patch(name,entry,name="Updated")
assert run(u,s+"skus/"+sku["id"]+"/prices")["total"]==1
assert patch("customers",user,contact="internal")["contact"]=="***"
member=post("members",userId="reviewer",role="admin")
patch("members",member,role="admin",active=True)
v=Client("reviewer")
promo=post("promotions",name="Demo",discount="1.25",funding="MERCHANT",start="2020-01-01",end="2099-01-01")
patch("promotions",promo,name="Promo")
ad=post("ads",name="Ads")
patch("ads",ad,name="Renamed")
post("orders/"+order["id"]+"/actions/fulfill",version=2)
rf=post("orders/"+order["id"]+"/actions/refund",version=3,quantity=1,description="return")
post("members",userId="operator",role="inventory")
warehouse=Client("operator")
work=run(warehouse,s+"refunds")["items"][0]
assert work==run(warehouse,s+"refunds/"+rf["id"])
assert work["skuId"]==sku["id"] and "amount" not in work
received=run(warehouse,s+"refunds/"+rf["id"]+"/actions/receive",dict(version=1,condition="SALEABLE"))
assert received["status"]=="RECEIVED" and set(received)==set(work)
pending=post("orders",customerId=user["id"],items=[dict(skuId=sku["id"],quantity=1)],promotionId=promo["id"])
assert pending["payableAmount"]=="3.10"
post("orders/"+pending["id"]+"/actions/cancel",version=1)
stock=run(u,s+"inventory")["items"][0]
a=post("approvals",kind="restock",targetId=stock["id"],after=3)
cmd=s+"approvals/"+a["id"]+"/actions/"
run(v,cmd+"approve",{"version":1})
receipt=run(v,cmd+"execute",{"version":2})
assert run(v,cmd+"reconcile",{})==receipt
task=run(u,s+"purchase-tasks")["items"][0]
task=patch("purchase-tasks",task,expectedDate="2099-01-01")
post("purchase-tasks/"+task["id"]+"/actions/receive",version=task["version"])
a=post("approvals",kind="budget",targetId=ad["id"],after=100)
run(v,s+"approvals/"+a["id"]+"/actions/reject",{"version":1})
rule=post("inspections",name="Stock",threshold=5)
patch("inspections",rule,threshold=8)
notice=post("inspections/"+rule["id"]+"/actions/run",version=2)
post("notices/"+notice["id"]+"/actions/read")
for r in "categories products skus orders refunds inventory ledger purchase-tasks promotions ads customers imports members roles audit notices approvals receipts inspections".split():
    listing=run(u,s+r)
    assert listing["total"]>0 and len(listing["items"])<=20
    run(u,s+r+"/"+listing["items"][0]["id"])
run(u,s+"ad-days")
# Empty shops need an explicit advertising fact before a detail read.
print("Campaign for fixture:",ad["id"],flush=True)
if __name__=="__main__":
    import subprocess
    stmt="insert into ad_days(tenant_id,shop_id,campaign_id,business_date,spend,revenue,impressions,clicks,conversions) values ('demo','"+str(uuid.UUID(shop["id"]))+"','"+str(uuid.UUID(ad["id"]))+"',current_date,1,3,4,2,1)"
    # Only on a disposable stack with the relay disabled, and only for this run's payment.
    stmt+=";update payment_event set attempts=10,lease_version=10,ready_at=now()-interval '1 minute' where sent_at is null and lease_version=0 and order_id='"+str(uuid.UUID(order["id"]))+"'"
    subprocess.run(["docker","compose","-p",__import__("os").environ["COMPOSE_PROJECT_NAME"],"exec","-T","db","psql","-U","postgres","-d","xury_commerce","-v","ON_ERROR_STOP=1","-c",stmt],check=True)
    day=run(u,s+"ad-days")["items"][0]
    run(u,s+"ad-days/"+day["id"])
    run(u,s+"metrics/ads")
    run(u,s+"metrics/inventory-risk")
    run(warehouse,s+"metrics/inventory-risk?leadDays=7&safetyDays=2")
    failure=run(u,s+"delivery-failures")["items"][0]
    assert failure["orderId"]==order["id"]
    recovered=post("delivery-failures/"+failure["id"]+"/actions/retry",version=failure["version"],reason="fixture")
    assert recovered["status"]=="QUEUED" and run(u,s+"delivery-failures")["total"]==0
    run(u,"/auth/logout",verb="POST")
    assert not set(routes)-seen,set(routes)-seen
    assert len(seen)==86
    print("PASS",len(seen),"routes and response shapes")
