package com.xury.ops;

import org.quartz.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.*;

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
  Trigger checkDeadlines(JobDetail closeExpiredOrders) {
    return TriggerBuilder.newTrigger()
        .withIdentity("order-deadlines")
        .forJob(closeExpiredOrders)
        .withSchedule(
            SimpleScheduleBuilder.repeatMinutelyForever()
                .withMisfireHandlingInstructionNowWithExistingCount())
        .build();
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
