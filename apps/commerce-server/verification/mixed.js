// Only run inside an isolated demonstration Compose network.
import http from "k6/http";
import { check, fail, sleep } from "k6";
import { Counter } from "k6/metrics";
const trades = new Counter("closed_trades");
export const options = {
  noCookiesReset: true, vus: 20, duration: "30s",
  summaryTrendStats: ["avg","med","p(95)","p(99)","max"],
  thresholds: {
    "http_req_duration{phase:read}":["p(95)<300"],
    "http_req_duration{phase:write}":["p(95)<500"],
    http_req_failed:["rate==0"], checks:["rate==1"], closed_trades:["count>0"]
  }
};

const root = "http://api:8080/api/v1";
let shop, token, body;
function checked(response, status) {
  if (!check(response, {"expected HTTP status":r=>r.status===status})) fail("HTTP "+response.status);
  return response;
}
function write(path,data,key) {
  return checked(http.post(shop+path, JSON.stringify(data), {
    tags:{phase:"write",name:path==="orders"?"create":"cancel"},
    headers:{"X-CSRF-TOKEN":token,"Content-Type":"application/json","Idempotency-Key":key}
  }), path==="orders"?201:200).json();
}
export default function () {
  if (!shop) {
    if (!__ENV.XURY_TEST_SHOP || !__ENV.XURY_TEST_RUN) fail("isolated fixture required");
    const csrf=checked(http.get(root+"/auth/session"),200).json("csrf");
    checked(http.post(root+"/auth/login",{username:"admin",password:__ENV.XURY_DEMO_PASSWORD},
      {headers:{"X-CSRF-TOKEN":csrf}}),204);
    token=checked(http.get(root+"/auth/session"),200).json("csrf");
    const base=root+"/shops/"+__ENV.XURY_TEST_SHOP+"/";
    const skuId=checked(http.get(base+"skus"),200).json("items.0.id");
    const customerId=checked(http.get(base+"customers"),200).json("items.0.id");
    body={customerId,items:[{skuId,quantity:1}]};
    shop=base;
  }
  if (__VU%4===0) {
    const id="bench-"+__ENV.XURY_TEST_RUN+"-"+__VU+"-"+__ITER;
    const order=write("orders",body,id);
    const result=write("orders/"+order.id+"/actions/cancel",{version:order.version},id+"-cancel");
    if(check(result,{"order cancelled":r=>r.status==="CANCELLED"})) trades.add(1);
  } else {
    const url=["inventory","orders","metrics/inventory-risk?leadDays=7&safetyDays=2"][__ITER%3];
    checked(http.get(shop+url,{tags:{phase:"read"}}),200);
  }
  sleep(0.1);
}
