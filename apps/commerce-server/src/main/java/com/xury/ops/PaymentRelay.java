package com.xury.ops;

import jakarta.annotation.PreDestroy;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import org.apache.rocketmq.client.apis.*;
import org.apache.rocketmq.client.apis.consumer.*;
import org.apache.rocketmq.client.apis.producer.Producer;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
class PaymentRelay {
  private static final String TOPIC = "XuryPayments";
  private final String endpoint;
  private final PaymentEvents events;
  private Producer producer;
  private PushConsumer consumer;

  PaymentRelay(@Value("${xury.broker:}") String endpoint, PaymentEvents events) {
    this.endpoint = endpoint;
    this.events = events;
  }

  @Scheduled(fixedDelayString = "${xury.dispatch-ms:3000}")
  void dispatch() {
    if (endpoint.isBlank()) return;
    try {
      var provider = ClientServiceProvider.loadService();
      if (producer == null || consumer == null) {
        var config = ClientConfiguration.newBuilder().setEndpoints(endpoint).build();
        if (producer == null)
          producer =
              provider.newProducerBuilder().setClientConfiguration(config).setTopics(TOPIC).build();
        if (consumer == null)
          consumer =
              provider
                  .newPushConsumerBuilder()
                  .setClientConfiguration(config)
                  .setConsumerGroup("XuryPaymentNotices")
                  .setSubscriptionExpressions(Map.of(TOPIC, FilterExpression.SUB_ALL))
                  .setMessageListener(
                      message -> {
                        events.consume(StandardCharsets.UTF_8.decode(message.getBody()).toString());
                        return ConsumeResult.SUCCESS;
                      })
                  .build();
      }
      for (int i = 0; i < 32; i++) {
        var event = events.claim();
        if (event == null) return;
        producer.send(
            provider
                .newMessageBuilder()
                .setTopic(TOPIC)
                .setKeys(event.id())
                .setBody(event.id().getBytes(StandardCharsets.UTF_8))
                .build());
        events.markSent(event);
      }
    } catch (Exception ex) {
      LoggerFactory.getLogger(PaymentRelay.class).warn("Payment delivery deferred", ex);
    }
  }

  @PreDestroy
  void close() throws Exception {
    try {
      if (consumer != null) consumer.close();
    } finally {
      if (producer != null) producer.close();
    }
  }
}
