package com.xury.ops;

import jakarta.annotation.PreDestroy;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import org.apache.rocketmq.client.apis.*;
import org.apache.rocketmq.client.apis.consumer.*;
import org.apache.rocketmq.client.apis.producer.Producer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
class PaymentRelay {
  private static final Logger log = LoggerFactory.getLogger(PaymentRelay.class);
  private static final String TOPIC = "XuryPayments";
  private final Object lock = new Object();
  private final String endpoint;
  private final PaymentEvents events;
  private volatile ClientServiceProvider provider;
  private volatile Producer producer;
  private volatile PushConsumer consumer;
  private volatile boolean closing;

  PaymentRelay(@Value("${xury.broker:}") String endpoint, PaymentEvents events) {
    this.endpoint = endpoint;
    this.events = events;
  }

  private void ensureClients() throws ClientException {
    if (producer != null && consumer != null) return;
    synchronized (lock) {
      if (closing) return;
      if (provider == null) provider = ClientServiceProvider.loadService();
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
                      try {
                        events.consume(
                            StandardCharsets.UTF_8.decode(message.getBody()).toString());
                        return ConsumeResult.SUCCESS;
                      } catch (Exception ex) {
                        log.warn("Payment event consumption failed", ex);
                        return ConsumeResult.FAILURE;
                      }
                    })
                .build();
    }
  }

  @Scheduled(fixedDelayString = "${xury.dispatch-ms:3000}")
  void dispatch() {
    if (endpoint.isBlank() || closing) return;
    try {
      ensureClients();
    } catch (Exception ex) {
      log.warn("Payment relay client init deferred", ex);
      return;
    }
    var activeProvider = provider;
    var activeProducer = producer;
    if (closing || activeProvider == null || activeProducer == null) return;
    for (int i = 0; i < 32 && !closing; i++) {
      PaymentEvents.Claim event;
      try {
        event = events.claim();
      } catch (Exception ex) {
        log.warn("Payment event claim deferred", ex);
        return;
      }
      if (event == null) return;
      try {
        activeProducer.send(
            activeProvider
                .newMessageBuilder()
                .setTopic(TOPIC)
                .setKeys(event.id())
                .setBody(event.id().getBytes(StandardCharsets.UTF_8))
                .build());
        events.markSent(event);
      } catch (Exception ex) {
        log.warn("Payment delivery deferred for event {}", event.id(), ex);
      }
    }
  }

  @PreDestroy
  void close() throws Exception {
    synchronized (lock) {
      closing = true;
      PushConsumer c = consumer;
      Producer p = producer;
      consumer = null;
      producer = null;
      try {
        if (c != null) c.close();
      } finally {
        if (p != null) p.close();
      }
    }
  }
}
