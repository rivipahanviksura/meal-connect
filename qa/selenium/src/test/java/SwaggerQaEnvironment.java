import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;

final class SwaggerQaEnvironment {
    private static final HttpClient HTTP = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(3))
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();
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
        requireVerifiedDatabase(uri);
        return uri;
    }

    private static void requireVerifiedDatabase(URI swaggerUri) {
        HttpRequest request = HttpRequest.newBuilder(swaggerUri.resolve("/__meal215_qa__/ready"))
                .timeout(Duration.ofSeconds(5))
                .GET()
                .build();
        String message = "Start the local backend with python serve_meal215_qa.py before running Selenium.";
        try {
            HttpResponse<String> response = HTTP.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200 || !"meal_connect_test".equals(response.body())) {
                throw new IllegalStateException(message);
            }
        } catch (IOException error) {
            throw new IllegalStateException(message, error);
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(message, error);
        }
    }

    static void requireExpectedPage(URI expected, String actualUrl) {
        if (!expected.equals(URI.create(actualUrl))) {
            throw new IllegalStateException("Swagger navigated away from the configured local docs URL.");
        }
    }
}
