FROM eclipse-temurin:21-jre@sha256:29a28010cbba870b62ada5c495c258393aef8476c9ba886059de4901024bbd6b
WORKDIR /opt/xury
COPY target/commerce-server-0.1.0.jar app.jar
ENV HOME=/tmp
USER 10001:10001
ENTRYPOINT ["java","-Duser.home=/tmp","-jar","app.jar"]
