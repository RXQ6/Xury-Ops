package com.xury.ops;

import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

@Component
record Expiry(Store db, TransactionTemplate transactions) {

  void sweep() {
    for (var shop : db.all("select id,tenant_id as tenant from shop order by id")) {
      try {
        transactions.executeWithoutResult(
            tx -> {
              db.scope(shop.str("tenant"), shop.id(), "scheduler");
              for (int batch = 0; batch < 4; batch++) {
                var expired =
                    db.all(
                        """
                        select * from orders where status='PENDING_PAYMENT' and expires_at<=now()
                        order by expires_at,id limit 50 for update skip locked
                        """);
                if (expired.isEmpty()) break;
                for (var order : expired) {
                  new Trade(db).settle(order, "CLOSED");
                  db.run(
                      "insert into audit(actor,action,target_id,request_key)"
                          + " values('scheduler','close',?,?)",
                      order.id(),
                      order.id());
                }
                if (expired.size() < 50) break;
              }
            });
      } catch (DataAccessException e) {
        LoggerFactory.getLogger(Expiry.class).warn("Expiry failed for shop {}", shop.id(), e);
      }
    }
  }
}
