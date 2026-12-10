import java.net.URI;
import java.util.List;

final class SwaggerQaEnvironment {
    private SwaggerQaEnvironment() {
    }

    static URI swaggerUri() {
        if (!"meal_connect_test".equals(System.getProperty("qa.test.database"))) {
            throw new IllegalStateException(
                    "Use a verified local meal_connect_test backend and set -Dqa.test.database=meal_connect_test."
            );
        }
        URI uri = URI.create(System.getProperty("swagger.url", "http://127.0.0.1:8001/docs"));
        if (!List.of("http", "https").contains(String.valueOf(uri.getScheme()))
                || !List.of("localhost", "127.0.0.1", "[::1]").contains(String.valueOf(uri.getHost()))
                || uri.getRawUserInfo() != null
                || !"/docs".equals(uri.getPath())
                || uri.getRawQuery() != null
                || uri.getRawFragment() != null) {
            throw new IllegalArgumentException("Swagger QA requires a local /docs URL.");
        }
        return uri;
    }

    static void requireExpectedPage(URI expected, String actualUrl) {
        if (!expected.equals(URI.create(actualUrl))) {
            throw new IllegalStateException("Swagger navigated away from the configured local docs URL.");
        }
    }
}
