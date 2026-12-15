package db.migration;

import java.nio.charset.StandardCharsets;
import java.sql.Statement;
import java.util.Locale;
import org.flywaydb.core.api.migration.*;
import org.springframework.core.io.ClassPathResource;

/** Read Quartz 2.5.2's schema once on a new DB. Never run its teardown or COMMIT. */
public class V4__Scheduler extends BaseJavaMigration {
  @Override
  public void migrate(Context context) throws Exception {
    var schema = new ClassPathResource("org/quartz/impl/jdbcjobstore/tables_postgres.sql");
    String sql = schema.getContentAsString(StandardCharsets.UTF_8).replaceAll("(?m)^--.*$", "");
    int tables = 0;
    try (Statement s = context.getConnection().createStatement()) {
      for (String piece : sql.split(";")) {
        String ddl = piece.strip().toLowerCase(Locale.ROOT);
        if (ddl.isBlank() || ddl.equals("commit") || ddl.startsWith("drop table if exists qrtz_"))
          continue;
        if (ddl.startsWith("create table qrtz_")) {
          s.execute(ddl);
          String name = ddl.substring(13, ddl.indexOf('(')).strip();
          s.execute("grant select,insert,update,delete on " + name + " to xury_app");
          tables++;
        } else if (ddl.startsWith("create index ")) s.execute(ddl);
        else throw new IllegalStateException("Unknown Quartz DDL");
      }
    }
    if (tables != 11) throw new IllegalStateException("Unsupported Quartz schema");
  }
}
