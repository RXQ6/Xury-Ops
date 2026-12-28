package com.xury.ops;

import org.quartz.*;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.*;
import org.springframework.context.annotation.*;
import org.springframework.dao.DataAccessException;
import org.springframework.transaction.support.TransactionTemplate;

@Configuration
class Jobs {
  @Bean
  JobDetail closeExpiredOrders() {
    return JobBuilder.newJob(ExpiryJob.class)
        .withIdentity("close-expired-orders")
        .storeDurably()
        .build();
  }

  @Bean
  Trigger checkDeadlines(@Qualifier("closeExpiredOrders") JobDetail closeExpiredOrders) {
    return TriggerBuilder.newTrigger()
        .withIdentity("order-deadlines")
        .forJob(closeExpiredOrders)
        .withSchedule(
            SimpleScheduleBuilder.repeatMinutelyForever()
                .withMisfireHandlingInstructionNowWithExistingCount())
        .build();
  }

  @Bean
  JobDetail updateSales() {
    return JobBuilder.newJob(SalesJob.class).withIdentity("update-sales").storeDurably().build();
  }

  @Bean
  Trigger refreshDays(@Qualifier("updateSales") JobDetail job) {
    return TriggerBuilder.newTrigger()
        .withIdentity("sales-days")
        .forJob(job)
        .withSchedule(
            SimpleScheduleBuilder.repeatMinutelyForever()
                .withMisfireHandlingInstructionNowWithExistingCount())
        .build();
  }

  @DisallowConcurrentExecution
  public static class SalesJob implements Job {
    @Autowired Store db;
    @Autowired TransactionTemplate transactions;

    @Override
    public void execute(JobExecutionContext context) {
      for (var shop : db.all("select id,tenant_id as tenant from shop order by id")) {
        try {
          transactions.executeWithoutResult(
              tx -> {
                db.scope(shop.str("tenant"), shop.id(), "scheduler");
                Boolean dirty =
                    db.jdbc()
                        .queryForObject(
                            "select exists(select 1 from sales_dirty)", Boolean.class);
                if (Boolean.TRUE.equals(dirty)) db.scalar("select refresh_sales()");
              });
        } catch (DataAccessException e) {
          LoggerFactory.getLogger(SalesJob.class)
              .warn("Sales refresh failed for shop {}", shop.id(), e);
        }
      }
    }
  }

  @DisallowConcurrentExecution
  public static class ExpiryJob implements Job {
    @Autowired Expiry expiry;

    @Override
    public void execute(JobExecutionContext context) {
      expiry.sweep();
    }
  }
}
