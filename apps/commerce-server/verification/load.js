import http from "k6/http";
import { check, sleep, fail } from "k6";
export const options = {
  noCookiesReset: true, vus: 20, duration: "30s",
  thresholds: {"http_req_duration{phase:read}":["p(95)<300"],checks:["rate==1"]},
};
const api = "http://api:8080/api/v1";
let shop;
export default function () {
  if (!shop) {
    const csrf = http.get(api + "/auth/session").json("csrf");
    const login = http.post(api + "/auth/login", {
      username:"admin",password:__ENV.XURY_DEMO_PASSWORD
    }, {headers:{"X-CSRF-TOKEN":csrf}});
    if(login.status !== 204)fail("login failed");
    shop = http.get(api+"/shops").json("0.id");
    if(!shop)fail("no shops");
  }
  const r=http.get(api+"/shops/"+shop+"/inventory?pageSize=20",{tags:{phase:"read"}});
  check(r,{"shop inventory visible":r=>r.status===200 && r.json("total")>0});
  sleep(0.1);
}
