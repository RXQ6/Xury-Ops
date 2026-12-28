package com.xury.ops;

import java.util.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.*;
import org.springframework.http.ResponseEntity;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MissingRequestHeaderException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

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
  private static final Logger log = LoggerFactory.getLogger(Failures.class);

  @ExceptionHandler(Problem.class)
  ResponseEntity<?> failure(Problem p) {
    return ResponseEntity.status(p.status).body(payload(p.getMessage(), false));
  }

  static Map<String, Object> payload(String code, boolean retryable) {
    return Map.of(
        "code",
        code,
        "message",
        code,
        "requestId",
        Objects.toString(org.slf4j.MDC.get("requestId"), "unknown"),
        "retryable",
        retryable);
  }

  @ExceptionHandler({EmptyResultDataAccessException.class, NoResourceFoundException.class})
  ResponseEntity<?> absent() {
    return failure(Problem.missing());
  }

  @ExceptionHandler(TransientDataAccessException.class)
  ResponseEntity<?> transientConflict(TransientDataAccessException ex) {
    log.warn("Transient data conflict: {}", ex.getClass().getSimpleName());
    return ResponseEntity.status(409).body(payload("DATA_CONFLICT", true));
  }

  @ExceptionHandler({DataIntegrityViolationException.class, ConcurrencyFailureException.class})
  ResponseEntity<?> conflict(RuntimeException ex) {
    log.warn("Data conflict: {}", ex.getClass().getSimpleName());
    return failure(new Problem(409, "DATA_CONFLICT"));
  }

  @ExceptionHandler(MissingRequestHeaderException.class)
  ResponseEntity<?> missingHeader() {
    return ResponseEntity.status(400).body(payload("MISSING_HEADER", false));
  }

  @ExceptionHandler(MissingServletRequestParameterException.class)
  ResponseEntity<?> missingParam() {
    return ResponseEntity.status(400).body(payload("MISSING_PARAMETER", false));
  }

  @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
  ResponseEntity<?> methodNotAllowed() {
    return ResponseEntity.status(405).body(payload("METHOD_NOT_ALLOWED", false));
  }

  @ExceptionHandler({
    IllegalArgumentException.class,
    ArithmeticException.class,
    MethodArgumentTypeMismatchException.class,
    org.springframework.http.converter.HttpMessageNotReadableException.class
  })
  ResponseEntity<?> invalid() {
    return failure(new Problem(422, "INVALID_INPUT"));
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<?> unexpected(Exception ex) {
    log.error("Unhandled server error", ex);
    return ResponseEntity.status(500).body(payload("INTERNAL_ERROR", true));
  }
}
