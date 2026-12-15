package com.xury.ops;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class ServerTest {
  @Test
  void executable() throws Exception {
    assertThat(Class.forName("com.xury.ops.Commerce").getMethod("main", String[].class))
        .isNotNull();
  }
}
