// Java 21 with Jackson Databind 3 on the class path.
// java -cp "lib/*" Summarize.java < example.json > summary.json
// Supply expected subjects independently. Use http=0 on client/tool failure.
// Only explicit access denials without data may be reported as 401/403.
import java.util.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

public class Summarize {
    static Map<String,Object> aggregate(JsonNode check) {
        String id = check.path("id").asString("");
        var error = Map.<String,Object>of("id", id, "status", "ERROR");
        var rows = check.path("rows");
        if (!rows.isArray() || !check.path("http").isInt()) return error;
        int http = check.path("http").intValue();
        if ((http == 401 || http == 403) && rows.isEmpty())
            return Map.of("id", id, "status", "DENIED", "http", http);
        if (http != 200) return error;
        var subject = check.path("subject");
        boolean matched = !rows.isEmpty() && subject.isString() && !subject.asString().isBlank();
        var orders = new HashSet<String>();
        int uls = 0, chw = 0, masked = 0;
        long total = 0;
        for (var row : rows) {
            matched &= subject.equals(row.path("end_user"));
            var key = row.path("order_id");
            if (key.isString() && !key.asString().isBlank()) orders.add(key.asString());
            switch (row.path("plant_code").asString("")) {
                case "ULS" -> uls++;
                case "CHW" -> chw++;
            }
            var amount = row.path("estimated_loss_krw");
            if (amount.isNull()) masked++;
            else if (amount.isIntegralNumber() && amount.canConvertToLong() && amount.longValue() >= 0)
                total = Math.addExact(total, amount.longValue());
            else return error;
        }
        var output = new LinkedHashMap<String,Object>();
        output.put("id", id);
        output.put("status", "RETURNED");
        output.put("identityMatch", matched);
        output.put("uniqueOrders", orders.size() == rows.size());
        output.put("uls", uls);
        output.put("chw", chw);
        output.put("other", rows.size() - uls - chw);
        output.put("masked", masked);
        output.put("total", masked == rows.size() ? null : total);
        return output;
    }
    public static void main(String[] args) {
        try {
            var mapper = JsonMapper.builder().build();
            var input = mapper.readTree(System.in);
            var results = new ArrayList<Map<String,Object>>();
            if (!input.path("checks").isArray()) throw new IllegalArgumentException();
            for (var check : input.path("checks")) results.add(aggregate(check));
            System.out.println(mapper.writeValueAsString(Map.of("version", 1, "source", input.get("source"), "route", input.get("route"),
                "tool", input.get("tool"), "checkedAt", input.get("checkedAt"), "results", results)));
        } catch (Exception invalid) {
            System.err.println("Invalid input. See example.json.");
            System.exit(1);
        }
    }
}
