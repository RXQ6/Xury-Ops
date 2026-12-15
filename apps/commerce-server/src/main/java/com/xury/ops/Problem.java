package com.xury.ops;

import java.util.*;
import org.springframework.dao.*;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

class Problem extends RuntimeException {
  final int status;

  Problem(int status, String code) {
    super(code);
    this.status = status;
  }

  static void require(boolean ok, String code) {
    if (!ok) throw new Problem(422, code);
  }

  static void check(boolean ok, String code) {
    if (!ok) throw new Problem(409, code);
  }

  static void allow(boolean ok) {
    if (!ok) throw new Problem(403, "FORBIDDEN");
  }

  static Problem missing() {
    return new Problem(404, "NOT_FOUND");
  }
}

@RestControllerAdvice
class Failures {
  @ExceptionHandler(Problem.class)
  ResponseEntity<?> failure(Problem p) {
    return ResponseEntity.status(p.status)
        .body(
            Map.of(
                "code",
                p.getMessage(),
                "message",
                p.getMessage(),
                "requestId",
                Objects.toString(org.slf4j.MDC.get("requestId"), "unknown"),
                "retryable",
                false));
  }

  @ExceptionHandler(EmptyResultDataAccessException.class)
  ResponseEntity<?> absent() {
    return failure(Problem.missing());
  }

  @ExceptionHandler({DataIntegrityViolationException.class, ConcurrencyFailureException.class})
  ResponseEntity<?> conflict() {
    return failure(new Problem(409, "DATA_CONFLICT"));
  }

  @ExceptionHandler({
    IllegalArgumentException.class,
    ArithmeticException.class,
    org.springframework.http.converter.HttpMessageNotReadableException.class
  })
  ResponseEntity<?> invalid() {
    return failure(new Problem(422, "INVALID_INPUT"));
  }
}
