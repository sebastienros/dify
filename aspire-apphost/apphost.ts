// Aspire TypeScript AppHost
// For more information, see: https://aspire.dev

import { ProbeType, createBuilder } from './.modules/aspire.js';
import type { EnvironmentCallbackContext } from './.modules/aspire.js';
import { refExpr } from './.modules/base.js';

const builder = await createBuilder();

const difyRoot = '..';
const ssrfProxyConfigPath = `${difyRoot}/docker/ssrf_proxy/squid.conf.template`;
const ssrfProxyEntrypointPath = `${difyRoot}/docker/ssrf_proxy/docker-entrypoint.sh`;

const dbPassword = builder.addParameterWithGeneratedValue('dify-db-password', {
    minLength: 24,
    minLower: 1,
    minUpper: 1,
    minNumeric: 1,
    lower: true,
    upper: true,
    numeric: true,
}, {
    secret: true,
    persist: true,
});

const redisPassword = builder.addParameterWithGeneratedValue('dify-redis-password', {
    minLength: 24,
    minLower: 1,
    minUpper: 1,
    minNumeric: 1,
    lower: true,
    upper: true,
    numeric: true,
}, {
    secret: true,
    persist: true,
});

const secretKey = builder.addParameterWithGeneratedValue('dify-secret-key', {
    minLength: 48,
    minLower: 1,
    minUpper: 1,
    minNumeric: 1,
    lower: true,
    upper: true,
    numeric: true,
}, {
    secret: true,
    persist: true,
});

const sandboxApiKey = builder.addParameterWithGeneratedValue('dify-sandbox-api-key', {
    minLength: 24,
    minLower: 1,
    minUpper: 1,
    minNumeric: 1,
    lower: true,
    upper: true,
    numeric: true,
}, {
    secret: true,
    persist: true,
});

const pluginDaemonKey = builder.addParameterWithGeneratedValue('dify-plugin-daemon-key', {
    minLength: 48,
    minLower: 1,
    minUpper: 1,
    minNumeric: 1,
    lower: true,
    upper: true,
    numeric: true,
}, {
    secret: true,
    persist: true,
});

const pluginInnerApiKey = builder.addParameterWithGeneratedValue('dify-plugin-inner-api-key', {
    minLength: 48,
    minLower: 1,
    minUpper: 1,
    minNumeric: 1,
    lower: true,
    upper: true,
    numeric: true,
}, {
    secret: true,
    persist: true,
});

const weaviateApiKey = builder.addParameterWithGeneratedValue('dify-weaviate-api-key', {
    minLength: 32,
    minLower: 1,
    minUpper: 1,
    minNumeric: 1,
    lower: true,
    upper: true,
    numeric: true,
}, {
    secret: true,
    persist: true,
});

const celeryBrokerUrl = refExpr`redis://:${await redisPassword}@redis:6379/1`;

const db = await builder.addContainer('db-postgres', 'postgres:15-alpine')
    .withContainerNetworkAlias('db_postgres')
    .withEnvironment('POSTGRES_PASSWORD', dbPassword)
    .withEnvironment('POSTGRES_DB', 'dify')
    .withEnvironment('PGDATA', '/var/lib/postgresql/data/pgdata')
    .withVolume('/var/lib/postgresql/data');

const redis = await builder.addContainer('redis', 'redis:6-alpine')
    .withContainerNetworkAlias('redis')
    .withEnvironment('REDISCLI_AUTH', redisPassword)
    .withEntrypoint('sh')
    .withArgs(['-c', 'redis-server --requirepass "$REDISCLI_AUTH"'])
    .withVolume('/data');

const ssrfProxy = await builder.addContainer('ssrf-proxy', 'ubuntu/squid:latest')
    .withContainerNetworkAlias('ssrf_proxy')
    .withBindMount(ssrfProxyConfigPath, '/etc/squid/squid.conf.template')
    .withBindMount(ssrfProxyEntrypointPath, '/docker-entrypoint-mount.sh')
    .withEntrypoint('sh')
    .withArgs([
        '-c',
        'cp /docker-entrypoint-mount.sh /docker-entrypoint.sh && sed -i \'s/\\r$//\' /docker-entrypoint.sh && chmod +x /docker-entrypoint.sh && /docker-entrypoint.sh',
    ])
    .withEnvironment('HTTP_PORT', '3128')
    .withEnvironment('COREDUMP_DIR', '/var/spool/squid')
    .withEnvironment('REVERSE_PROXY_PORT', '8194')
    .withEnvironment('SANDBOX_HOST', 'sandbox')
    .withEnvironment('SANDBOX_PORT', '8194')
    .withEndpoint({ name: 'http', targetPort: 3128, isProxied: false });

const sandbox = await builder.addContainer('sandbox', 'langgenius/dify-sandbox:0.2.14')
    .withContainerNetworkAlias('sandbox')
    .withEnvironment('API_KEY', sandboxApiKey)
    .withEnvironment('GIN_MODE', 'release')
    .withEnvironment('WORKER_TIMEOUT', '15')
    .withEnvironment('ENABLE_NETWORK', 'true')
    .withEnvironment('HTTP_PROXY', 'http://ssrf_proxy:3128')
    .withEnvironment('HTTPS_PROXY', 'http://ssrf_proxy:3128')
    .withEnvironment('SANDBOX_PORT', '8194')
    .withVolume('/dependencies')
    .withVolume('/conf')
    .withHttpEndpoint({ name: 'http', targetPort: 8194, isProxied: false })
    .waitFor(ssrfProxy);

const weaviate = await builder.addContainer('weaviate', 'semitechnologies/weaviate:1.27.0')
    .withContainerNetworkAlias('weaviate')
    .withEnvironment('PERSISTENCE_DATA_PATH', '/var/lib/weaviate')
    .withEnvironment('QUERY_DEFAULTS_LIMIT', '25')
    .withEnvironment('AUTHENTICATION_ANONYMOUS_ACCESS_ENABLED', 'true')
    .withEnvironment('DEFAULT_VECTORIZER_MODULE', 'none')
    .withEnvironment('CLUSTER_HOSTNAME', 'node1')
    .withEnvironment('AUTHENTICATION_APIKEY_ENABLED', 'true')
    .withEnvironment('AUTHENTICATION_APIKEY_ALLOWED_KEYS', weaviateApiKey)
    .withEnvironment('AUTHENTICATION_APIKEY_USERS', 'hello@dify.local')
    .withEnvironment('AUTHORIZATION_ADMINLIST_ENABLED', 'true')
    .withEnvironment('AUTHORIZATION_ADMINLIST_USERS', 'hello@dify.local')
    .withEnvironment('DISABLE_TELEMETRY', 'false')
    .withVolume('/var/lib/weaviate')
    .withHttpEndpoint({ name: 'http', targetPort: 8080, isProxied: false });

let api = builder.addDockerfile('dify-api', `${difyRoot}/api`)
    .withContainerNetworkAlias('api')
    .withHttpEndpoint({ name: 'http', port: 5001, targetPort: 5001, isProxied: false })
    .withEnvironment('MIGRATION_ENABLED', 'true')
    .withEnvironment('DB_TYPE', 'postgresql')
    .withEnvironment('DB_USERNAME', 'postgres')
    .withEnvironment('DB_PASSWORD', dbPassword)
    .withEnvironment('DB_HOST', 'db_postgres')
    .withEnvironment('DB_PORT', '5432')
    .withEnvironment('DB_DATABASE', 'dify')
    .withEnvironment('REDIS_HOST', 'redis')
    .withEnvironment('REDIS_PORT', '6379')
    .withEnvironment('REDIS_PASSWORD', redisPassword)
    .withEnvironment('CELERY_BROKER_URL', celeryBrokerUrl)
    .withEnvironment('SECRET_KEY', secretKey)
    .withEnvironment('INTERNAL_FILES_URL', 'http://api:5001')
    .withEnvironment('WEAVIATE_ENDPOINT', 'http://weaviate:8080')
    .withEnvironment('WEAVIATE_API_KEY', weaviateApiKey)
    .withEnvironment('SSRF_PROXY_HTTP_URL', 'http://ssrf_proxy:3128')
    .withEnvironment('SSRF_PROXY_HTTPS_URL', 'http://ssrf_proxy:3128')
    .waitFor(db)
    .waitFor(redis)
    .waitFor(weaviate)
    .waitFor(sandbox);

const pluginDaemon = builder.addContainer('plugin-daemon', 'langgenius/dify-plugin-daemon:0.5.3-local')
    .withContainerNetworkAlias('plugin_daemon')
    .withEnvironment('LOG_OUTPUT_FORMAT', 'text')
    .withEnvironment('DB_DATABASE', 'dify_plugin')
    .withEnvironment('REDIS_HOST', 'redis')
    .withEnvironment('REDIS_PORT', '6379')
    .withEnvironment('REDIS_PASSWORD', redisPassword)
    .withEnvironment('SERVER_PORT', '5002')
    .withEnvironment('SERVER_KEY', pluginDaemonKey)
    .withEnvironment('MAX_PLUGIN_PACKAGE_SIZE', '52428800')
    .withEnvironment('PPROF_ENABLED', 'false')
    .withEnvironment('DIFY_INNER_API_URL', api.getEndpoint('http'))
    .withEnvironment('DIFY_INNER_API_KEY', pluginInnerApiKey)
    .withEnvironment('PLUGIN_REMOTE_INSTALLING_HOST', '0.0.0.0')
    .withEnvironment('PLUGIN_REMOTE_INSTALLING_PORT', '5003')
    .withEnvironment('PLUGIN_WORKING_PATH', '/app/storage/cwd')
    .withEnvironment('PYTHON_ENV_INIT_TIMEOUT', '120')
    .withEnvironment('PLUGIN_MAX_EXECUTION_TIMEOUT', '600')
    .withEnvironment('PLUGIN_STORAGE_TYPE', 'local')
    .withEnvironment('PLUGIN_STORAGE_LOCAL_ROOT', '/app/storage')
    .withEnvironment('PLUGIN_INSTALLED_PATH', 'plugin')
    .withEnvironment('PLUGIN_PACKAGE_CACHE_PATH', 'plugin_packages')
    .withEnvironment('PLUGIN_MEDIA_CACHE_PATH', 'assets')
    .withEnvironment('THIRD_PARTY_SIGNATURE_VERIFICATION_ENABLED', 'true')
    .withEnvironment('THIRD_PARTY_SIGNATURE_VERIFICATION_PUBLIC_KEYS', '/app/keys/publickey.pem')
    .withEnvironment('FORCE_VERIFYING_SIGNATURE', 'false')
    .withVolume('/app/storage')
    .withHttpEndpoint({ name: 'http', port: 5002, targetPort: 5002, isProxied: false })
    .withEndpoint({ name: 'debug', port: 5003, targetPort: 5003, isProxied: false })
    .waitFor(api)
    .waitFor(redis);

api = api
    .withEnvironment('CONSOLE_API_URL', 'http://localhost:5001')
    .withEnvironment('SERVICE_API_URL', 'http://localhost:5001')
    .withEnvironment('FILES_URL', 'http://localhost:5001')
    .withEnvironment('TRIGGER_URL', 'http://localhost:5001')
    .withEnvironment('PLUGIN_DAEMON_URL', 'http://plugin_daemon:5002')
    .withEnvironment('PLUGIN_DAEMON_KEY', pluginDaemonKey)
    .withEnvironment('PLUGIN_REMOTE_INSTALL_PORT', '5003')
    .withEnvironment('PLUGIN_REMOTE_INSTALL_HOST', 'plugin_daemon')
    .withEnvironmentCallback(async ctx => {
        const environmentVariables = ctx.environmentVariables;
        const webUrl = await (await web.getEndpoint('http')).url.get();

        await environmentVariables.set('CONSOLE_WEB_URL', webUrl);
        await environmentVariables.set('APP_WEB_URL', webUrl);

        if (!await environmentVariables.containsKey('OTEL_EXPORTER_OTLP_HEADERS')
            && await environmentVariables.containsKey('OTEL_EXPORTER_OTLP_ENDPOINT')
            && await environmentVariables.containsKey('OTEL_EXPORTER_OTLP_PROTOCOL')) {
            const otlpEndpoint = await environmentVariables.get('OTEL_EXPORTER_OTLP_ENDPOINT');
            const otlpProtocol = await environmentVariables.get('OTEL_EXPORTER_OTLP_PROTOCOL');

            if (typeof otlpEndpoint === 'string' && typeof otlpProtocol === 'string') {
                await environmentVariables.set('ENABLE_OTEL', 'true');
                await environmentVariables.set('OTLP_BASE_ENDPOINT', otlpEndpoint);
                await environmentVariables.set('OTEL_EXPORTER_OTLP_PROTOCOL', otlpProtocol);
            }
        }
    })
    .withOtlpExporter();

const worker = builder.addDockerfile('dify-worker', `${difyRoot}/api`)
    .withContainerNetworkAlias('worker')
    .withEnvironment('MODE', 'worker')
    .withEnvironment('DB_TYPE', 'postgresql')
    .withEnvironment('DB_USERNAME', 'postgres')
    .withEnvironment('DB_PASSWORD', dbPassword)
    .withEnvironment('DB_HOST', 'db_postgres')
    .withEnvironment('DB_PORT', '5432')
    .withEnvironment('DB_DATABASE', 'dify')
    .withEnvironment('REDIS_HOST', 'redis')
    .withEnvironment('REDIS_PORT', '6379')
    .withEnvironment('REDIS_PASSWORD', redisPassword)
    .withEnvironment('CELERY_BROKER_URL', celeryBrokerUrl)
    .withEnvironment('SECRET_KEY', secretKey)
    .withEnvironment('INTERNAL_FILES_URL', 'http://api:5001')
    .withEnvironment('WEAVIATE_ENDPOINT', 'http://weaviate:8080')
    .withEnvironment('WEAVIATE_API_KEY', weaviateApiKey)
    .withEnvironment('SSRF_PROXY_HTTP_URL', 'http://ssrf_proxy:3128')
    .withEnvironment('SSRF_PROXY_HTTPS_URL', 'http://ssrf_proxy:3128')
    .withEnvironment('PLUGIN_DAEMON_URL', 'http://plugin_daemon:5002')
    .withEnvironment('PLUGIN_DAEMON_KEY', pluginDaemonKey)
    .waitFor(api)
    .waitFor(pluginDaemon)
    .waitFor(redis)
    .waitFor(weaviate)
    .waitFor(sandbox)
    .withEnvironmentCallback(async ctx => {
        const environmentVariables = ctx.environmentVariables;
        const apiUrl = await (await api.getEndpoint('http')).url.get();
        const webUrl = await (await web.getEndpoint('http')).url.get();

        await environmentVariables.set('CONSOLE_API_URL', apiUrl);
        await environmentVariables.set('SERVICE_API_URL', apiUrl);
        await environmentVariables.set('FILES_URL', apiUrl);
        await environmentVariables.set('TRIGGER_URL', apiUrl);
        await environmentVariables.set('CONSOLE_WEB_URL', webUrl);
        await environmentVariables.set('APP_WEB_URL', webUrl);
    });

const web = builder.addExecutable('dify-web', 'bash', '.', ['./run-dify-web-dev.sh'])
    .withHttpEndpoint({ name: 'http', port: 3100, targetPort: 3100, isProxied: false })
    .withEnvironment('NEXT_PUBLIC_DEPLOY_ENV', 'DEVELOPMENT')
    .withEnvironment('NEXT_PUBLIC_EDITION', 'SELF_HOSTED')
    .withEnvironmentCallback(async (ctx: EnvironmentCallbackContext) => {
        const environmentVariables = ctx.environmentVariables;
        const apiUrl = await (await api.getEndpoint('http')).url.get();
        const socketUrl = apiUrl.replace(/^http/, 'ws');

        await environmentVariables.set('NEXT_PUBLIC_API_PREFIX', `${apiUrl}/console/api`);
        await environmentVariables.set('NEXT_PUBLIC_PUBLIC_API_PREFIX', `${apiUrl}/api`);
        await environmentVariables.set('NEXT_PUBLIC_SOCKET_URL', socketUrl);
    })
    .withHttpProbe(ProbeType.Readiness, {
        endpointName: 'http',
        path: '/',
        initialDelaySeconds: 20,
        periodSeconds: 5,
        timeoutSeconds: 5,
    });

await builder.build().run();
