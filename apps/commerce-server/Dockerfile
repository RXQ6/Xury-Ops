FROM eclipse-temurin:21-jre@sha256:29a28010cbba870b62ada5c495c258393aef8476c9ba886059de4901024bbd6b
WORKDIR /opt/xury
COPY target/commerce-server-0.1.0.jar app.jar
ENV HOME=/tmp \
    JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75.0 -XX:+ExitOnOutOfMemoryError -Djava.security.egd=file:/dev/./urandom"
USER 10001:10001
HEALTHCHECK --interval=15s --timeout=3s --start-period=25s --retries=5 \
  CMD bash -c "exec 3<>/dev/tcp/127.0.0.1/8080 && printf 'GET /actuator/health HTTP/1.0\r\nHost: 127.0.0.1\r\n\r\n' >&3 && grep -q '\"status\":\"UP\"' <&3"
ENTRYPOINT ["java","-Duser.home=/tmp","-jar","app.jar"]
