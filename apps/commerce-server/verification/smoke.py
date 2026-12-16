"""Run against a disposable seeded Compose stack. Uses only Python stdlib."""
import json
import os
import uuid
from http.cookiejar import CookieJar
from urllib.parse import urlencode
from urllib.request import build_opener, HTTPCookieProcessor, Request

evidence=[]
base="http://127.0.0.1:"+os.environ.get("XURY_PORT","8080")+"/api/v1"
class Client:
    def __init__(self, user):
        self.browser=build_opener(HTTPCookieProcessor(CookieJar()))
        self.csrf=""
        self.csrf=self.call("/auth/session")["csrf"]
        self.call("/auth/login",urlencode({"username":user,"password":os.environ["XURY_DEMO_PASSWORD"]}))
        session=self.call("/auth/session")
        assert session["user"]==user
        self.csrf=session["csrf"]
    def call(self,path,data=None):
        form=isinstance(data,str)
        payload=(data if form else json.dumps(data)).encode() if data is not None else None
        headers={"Content-Type":"application/x-www-form-urlencoded" if form else "application/json",
                 "X-CSRF-TOKEN":self.csrf,"Idempotency-Key":str(uuid.uuid4())}
        with self.browser.open(Request(base+path,payload,headers),timeout=10) as reply:
            doc=json.loads(reply.read() or b"{}")
            evidence.append(("POST" if data is not None else "GET",path,reply.status,doc,None if form else data))
            return doc

p=Client("platform")
shop=p.call("/platform/tenants/demo/shops",dict(name="Smoke",code=uuid.uuid4().hex,initialAdminUserId="admin"))
u=Client("admin")
s="/shops/"+shop["id"]+"/"
cat=u.call(s+"categories",dict(name="Tea"))
product=u.call(s+"products",dict(name="Tea",category=cat["id"]))
sku=u.call(s+"skus",dict(productId=product["id"],name="Tea",price="4.35",cost="1.25",code="TEA"))
user=u.call(s+"customers",dict(name="Buyer"))
u.call(s+"imports",{"csv":"skuId,onHand\n"+sku["id"]+",20"})
order=u.call(s+"orders",dict(customerId=user["id"],items=[dict(skuId=sku["id"],quantity=4)]))
paid=u.call(s+"orders/"+order["id"]+"/actions/pay",{"version":1})
assert paid["status"]=="PAID"
assert u.call(s+"inventory")["items"][0]["available"]==16
profit=u.call(s+"metrics/sales")["current"]["profit"]
from decimal import Decimal
assert Decimal(profit)==Decimal("12.40"),profit
print("PASS session, shop, catalog, customer, import, payment, stock, profit",shop["id"])
