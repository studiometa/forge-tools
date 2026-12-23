import { describe, expect, it } from "vitest";
import * as v from "valibot";

import {
  UserAttributesSchema,
  ServerAttributesSchema,
  SiteAttributesSchema,
  DeploymentAttributesSchema,
  DeploymentStatusAttributesSchema,
  DeploymentOutputAttributesSchema,
  DeploymentScriptAttributesSchema,
  DatabaseAttributesSchema,
  DatabaseUserAttributesSchema,
  BackgroundProcessAttributesSchema,
  BackgroundProcessLogAttributesSchema,
  CertificateAttributesSchema,
  FirewallRuleAttributesSchema,
  SshKeyAttributesSchema,
  SecurityRuleAttributesSchema,
  RedirectRuleAttributesSchema,
  MonitorAttributesSchema,
  NginxTemplateAttributesSchema,
  RecipeAttributesSchema,
  ScheduledJobAttributesSchema,
  DomainAttributesSchema,
  LoadBalancingNodeAttributesSchema,
  CommandAttributesSchema,
  BackupConfigAttributesSchema,
  BackupAttributesSchema,
  StorageProviderAttributesSchema,
  OrganizationAttributesSchema,
  TeamAttributesSchema,
  EnvironmentAttributesSchema,
  PhpVersionAttributesSchema,
  PhpConfigAttributesSchema,
  PhpMaxUploadSizeAttributesSchema,
  PhpMaxExecutionTimeAttributesSchema,
  PhpOpcacheAttributesSchema,
  SiteRepositorySchema,
  DeploymentCommitSchema,
} from "./attributes.ts";

// Helper to test schema validation
function testSchema(
  name: string,
  schema: v.GenericSchema,
  validFixture: unknown,
  invalidFixture: unknown,
) {
  describe(name, () => {
    it("should validate a valid fixture", () => {
      expect(() => v.parse(schema, validFixture)).not.toThrow();
    });

    it("should reject an invalid fixture", () => {
      expect(() => v.parse(schema, invalidFixture)).toThrow();
    });
  });
}

testSchema(
  "UserAttributesSchema",
  UserAttributesSchema,
  { name: "John", email: "john@example.com", created_at: null, updated_at: null },
  { name: 123 },
);

testSchema(
  "ServerAttributesSchema",
  ServerAttributesSchema,
  {
    id: 1,
    credential_id: null,
    name: "web-1",
    type: "app",
    ubuntu_version: "22.04",
    ssh_port: 22,
    provider: "ocean2",
    identifier: null,
    size: "1gb",
    region: "nyc1",
    php_version: "8.2",
    php_cli_version: "8.2",
    opcache_status: null,
    database_type: "mysql8",
    db_status: "installed",
    redis_status: null,
    ip_address: "1.2.3.4",
    private_ip_address: null,
    revoked: false,
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
    connection_status: "connected",
    timezone: "UTC",
    local_public_key: null,
    is_ready: true,
  },
  { name: "web-1" },
);

describe("ServerAttributesSchema for a server that is not provisioned", () => {
  it("should accept null status fields", () => {
    expect(() =>
      v.parse(ServerAttributesSchema, {
        id: 1,
        credential_id: null,
        name: "web-1",
        type: "app",
        ubuntu_version: "24.04",
        ssh_port: 22,
        provider: "custom",
        identifier: null,
        size: "0GB",
        region: "VPS",
        php_version: "php84",
        php_cli_version: "php84",
        opcache_status: null,
        database_type: "",
        db_status: null,
        redis_status: null,
        ip_address: "203.0.113.10",
        private_ip_address: null,
        revoked: null,
        created_at: "2024-01-01T00:00:00Z",
        updated_at: "2024-01-01T00:00:00Z",
        connection_status: null,
        timezone: "UTC",
        local_public_key: null,
        is_ready: null,
      }),
    ).not.toThrow();
  });
});

testSchema(
  "SiteRepositorySchema",
  SiteRepositorySchema,
  { provider: "github", url: "org/repo", branch: "main", status: "installed" },
  { provider: 123 },
);

testSchema(
  "SiteAttributesSchema",
  SiteAttributesSchema,
  {
    name: "example.com",
    aliases: [],
    root_directory: null,
    web_directory: "/public",
    wildcards: null,
    status: "installed",
    repository: null,
    quick_deploy: null,
    deployment_status: null,
    deployment_url: "https://example.com",
    deployment_script: null,
    php_version: "8.2",
    app_type: "php",
    url: "https://example.com",
    https: true,
    isolated: false,
    user: "forge",
    database: null,
    shared_paths: null,
    uses_envoyer: false,
    zero_downtime_deployments: false,
    maintenance_mode: null,
    healthcheck_url: null,
    created_at: null,
    updated_at: null,
  },
  { name: 123 },
);

describe("SiteAttributesSchema — nullable aliases", () => {
  it("should accept null aliases (API returns null for some sites)", () => {
    const fixture = {
      name: "example.com",
      aliases: null,
      root_directory: null,
      web_directory: "/public",
      wildcards: null,
      status: "installed",
      repository: null,
      quick_deploy: null,
      deployment_status: null,
      deployment_url: "https://example.com",
      deployment_script: null,
      php_version: "8.2",
      app_type: "php",
      url: "https://example.com",
      https: true,
      isolated: false,
      user: "forge",
      database: null,
      shared_paths: null,
      uses_envoyer: false,
      zero_downtime_deployments: false,
      maintenance_mode: null,
      healthcheck_url: null,
      created_at: null,
      updated_at: null,
    };
    expect(() => v.parse(SiteAttributesSchema, fixture)).not.toThrow();
  });

  it("should accept aliases with values", () => {
    const fixture = {
      name: "example.com",
      aliases: ["www.example.com", "app.example.com"],
      root_directory: null,
      web_directory: "/public",
      wildcards: null,
      status: "installed",
      repository: null,
      quick_deploy: null,
      deployment_status: null,
      deployment_url: "https://example.com",
      deployment_script: null,
      php_version: "8.2",
      app_type: "php",
      url: "https://example.com",
      https: true,
      isolated: false,
      user: "forge",
      database: null,
      shared_paths: null,
      uses_envoyer: false,
      zero_downtime_deployments: false,
      maintenance_mode: null,
      healthcheck_url: null,
      created_at: null,
      updated_at: null,
    };
    expect(() => v.parse(SiteAttributesSchema, fixture)).not.toThrow();
  });

  it("should accept a site without PHP, deployment URL and with a deployment retention", () => {
    const fixture = {
      name: "example.com",
      aliases: null,
      root_directory: null,
      web_directory: "/public",
      wildcards: null,
      status: "installed",
      repository: null,
      quick_deploy: null,
      deployment_status: null,
      deployment_url: null,
      deployment_script: null,
      php_version: null,
      app_type: "Static HTML",
      url: "https://example.com",
      https: true,
      isolated: false,
      user: "forge",
      database: null,
      shared_paths: null,
      uses_envoyer: false,
      zero_downtime_deployments: false,
      maintenance_mode: null,
      healthcheck_url: null,
      deployment_retention: 5,
      created_at: null,
      updated_at: null,
    };
    const site = v.parse(SiteAttributesSchema, fixture);
    expect(site.php_version).toBeNull();
    expect(site.deployment_url).toBeNull();
    expect(site.deployment_retention).toBe(5);
  });
});

testSchema(
  "DeploymentCommitSchema",
  DeploymentCommitSchema,
  { hash: "abc123", author: "John", message: "fix", branch: "main" },
  { hash: 123 },
);

testSchema(
  "DeploymentAttributesSchema",
  DeploymentAttributesSchema,
  {
    commit: { hash: null, author: null, message: null, branch: null },
    status: "finished",
    type: "default",
    started_at: "2024-01-01T00:00:00Z",
    ended_at: null,
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
  },
  { status: 123 },
);

testSchema(
  "DeploymentStatusAttributesSchema",
  DeploymentStatusAttributesSchema,
  { status: "deploying", started_at: "2024-01-01T00:00:00Z" },
  { status: 123 },
);

describe("DeploymentStatusAttributesSchema — no deployment", () => {
  it("should accept a null status", () => {
    expect(() =>
      v.parse(DeploymentStatusAttributesSchema, { status: null, started_at: "" }),
    ).not.toThrow();
  });
});

testSchema(
  "DeploymentOutputAttributesSchema",
  DeploymentOutputAttributesSchema,
  { output: "Deployment finished." },
  { output: 123 },
);

testSchema(
  "DeploymentScriptAttributesSchema",
  DeploymentScriptAttributesSchema,
  { content: "cd /home/forge && git pull", auto_source: false },
  { content: "cd /home/forge && git pull", auto_source: "false" },
);

describe("DeploymentScriptAttributesSchema — no script", () => {
  it("should accept a null content", () => {
    expect(() =>
      v.parse(DeploymentScriptAttributesSchema, { content: null, auto_source: true }),
    ).not.toThrow();
  });
});

testSchema(
  "DatabaseAttributesSchema",
  DatabaseAttributesSchema,
  {
    name: "myapp",
    status: "installed",
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
  },
  { name: 123 },
);

testSchema(
  "DatabaseUserAttributesSchema",
  DatabaseUserAttributesSchema,
  {
    name: "forge",
    status: "installed",
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
  },
  { name: 123 },
);

testSchema(
  "BackgroundProcessAttributesSchema",
  BackgroundProcessAttributesSchema,
  {
    command: "php artisan queue:work",
    user: "forge",
    directory: null,
    processes: 1,
    status: "active",
    created_at: "2024-01-01T00:00:00Z",
  },
  { command: 123 },
);

testSchema(
  "BackgroundProcessLogAttributesSchema",
  BackgroundProcessLogAttributesSchema,
  { content: "queue worker started" },
  { content: 123 },
);

testSchema(
  "CertificateAttributesSchema",
  CertificateAttributesSchema,
  {
    type: "letsencrypt",
    verification_method: null,
    key_type: null,
    preferred_chain: null,
    request_status: "created",
    status: "active",
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
  },
  { type: 123 },
);

testSchema(
  "CertificateAttributesSchema of a certificate that Forge creates",
  CertificateAttributesSchema,
  {
    type: "letsencrypt",
    verification_method: "http-01",
    key_type: "ecdsa",
    preferred_chain: null,
    request_status: "creating",
    status: "installing",
    active: null,
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
  },
  { type: 123 },
);

testSchema(
  "FirewallRuleAttributesSchema",
  FirewallRuleAttributesSchema,
  {
    name: "SSH",
    port: "22",
    type: "allow",
    ip_address: null,
    status: null,
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
  },
  { name: 123 },
);

testSchema(
  "SshKeyAttributesSchema",
  SshKeyAttributesSchema,
  {
    name: "my-key",
    user: "forge",
    status: "installed",
    created_by: null,
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
  },
  { name: 123 },
);

testSchema(
  "SecurityRuleAttributesSchema",
  SecurityRuleAttributesSchema,
  {
    name: "admin",
    path: "/admin",
    status: null,
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
  },
  { name: 123 },
);

testSchema(
  "RedirectRuleAttributesSchema",
  RedirectRuleAttributesSchema,
  {
    from: "/old",
    to: "/new",
    type: "permanent",
    status: "installed",
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
  },
  { from: 123 },
);

testSchema(
  "MonitorAttributesSchema",
  MonitorAttributesSchema,
  {
    type: "disk",
    operator: "gte",
    threshold: 80,
    minutes: null,
    notify: "email",
    status: "active",
    state: "OK",
    state_changed_at: null,
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
  },
  { type: 123 },
);

testSchema(
  "NginxTemplateAttributesSchema",
  NginxTemplateAttributesSchema,
  { name: "default", content: "server { ... }", created_at: null, updated_at: null },
  { name: 123 },
);

testSchema(
  "RecipeAttributesSchema",
  RecipeAttributesSchema,
  {
    name: "deploy",
    user: "forge",
    script: "git pull",
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
  },
  { name: 123 },
);

testSchema(
  "ScheduledJobAttributesSchema",
  ScheduledJobAttributesSchema,
  {
    name: null,
    command: "php artisan schedule:run",
    user: "forge",
    frequency: "minutely",
    cron: "* * * * *",
    next_run_time: "2024-01-01T00:01:00Z",
    status: "active",
    created_at: null,
    updated_at: null,
  },
  { command: 123 },
);

testSchema(
  "CommandAttributesSchema",
  CommandAttributesSchema,
  {
    command: "ls -la",
    status: "finished",
    duration: "2s",
    user_id: 1,
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
  },
  { command: 123 },
);

testSchema(
  "BackupConfigAttributesSchema",
  BackupConfigAttributesSchema,
  {
    name: "daily",
    storage_provider_id: null,
    provider: "s3",
    bucket: null,
    directory: "/backups",
    schedule: "daily",
    displayable_schedule: "Daily",
    next_run_time: "2024-01-02T00:00:00Z",
    status: "active",
    day_of_week: null,
    time: null,
    cron_schedule: null,
    retention: 7,
    notify_email: null,
  },
  { name: 123 },
);

testSchema(
  "BackupAttributesSchema",
  BackupAttributesSchema,
  { status: "completed", is_partial: "false", size: 1024, finished_at: "2024-01-01T00:00:00Z" },
  { status: 123 },
);

describe("BackupAttributesSchema — finished_at", () => {
  it("should accept a timestamp or null", () => {
    const backup = { status: "completed", is_partial: "false", size: 1024 };
    expect(v.parse(BackupAttributesSchema, { ...backup, finished_at: 1_700_000_000 })).toEqual({
      ...backup,
      finished_at: 1_700_000_000,
    });
    expect(() => v.parse(BackupAttributesSchema, { ...backup, finished_at: null })).not.toThrow();
  });
});

testSchema(
  "StorageProviderAttributesSchema",
  StorageProviderAttributesSchema,
  {
    name: "Backups",
    provider: "custom",
    provider_name: "Custom (S3 Compatible)",
    region: "eu-west-1",
    bucket: "my-bucket",
    directory: null,
    endpoint: "https://s3.example.com",
    assume_role: false,
    in_use: true,
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
  },
  { name: 123 },
);

testSchema(
  "OrganizationAttributesSchema",
  OrganizationAttributesSchema,
  { name: "My Org", slug: "my-org", created_at: null, updated_at: null },
  { name: 123 },
);

testSchema(
  "TeamAttributesSchema",
  TeamAttributesSchema,
  { name: "studiometa", created_at: "2024-01-01T00:00:00Z", updated_at: null },
  { name: 123 },
);

testSchema(
  "EnvironmentAttributesSchema",
  EnvironmentAttributesSchema,
  { content: "APP_ENV=production" },
  { content: 123 },
);

testSchema(
  "PhpVersionAttributesSchema",
  PhpVersionAttributesSchema,
  {
    version: "8.3",
    binary_name: "php8.3",
    status: "installed",
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
  },
  { version: 83 },
);

testSchema(
  "PhpConfigAttributesSchema",
  PhpConfigAttributesSchema,
  { configuration: "memory_limit = 512M" },
  { configuration: null },
);

testSchema(
  "PhpMaxUploadSizeAttributesSchema",
  PhpMaxUploadSizeAttributesSchema,
  { max_upload_size: 64 },
  { max_upload_size: true },
);

describe("PHP limits — not set", () => {
  it("should accept null limits", () => {
    expect(() =>
      v.parse(PhpMaxUploadSizeAttributesSchema, { max_upload_size: null }),
    ).not.toThrow();
    expect(() =>
      v.parse(PhpMaxExecutionTimeAttributesSchema, { max_execution_time: null }),
    ).not.toThrow();
  });
});

testSchema(
  "PhpMaxExecutionTimeAttributesSchema",
  PhpMaxExecutionTimeAttributesSchema,
  { max_execution_time: 60 },
  { max_execution_time: true },
);

testSchema(
  "PhpOpcacheAttributesSchema",
  PhpOpcacheAttributesSchema,
  { opcache_enabled: true },
  { opcache_enabled: "yes" },
);

testSchema(
  "DomainAttributesSchema",
  DomainAttributesSchema,
  {
    name: "example.com",
    type: "alias",
    status: "enabled",
    www_redirect_type: "none",
    allow_wildcard_subdomains: false,
    created_at: "2024-01-01T00:00:00Z",
    updated_at: null,
  },
  { name: 123 },
);

testSchema(
  "LoadBalancingNodeAttributesSchema",
  LoadBalancingNodeAttributesSchema,
  { server_id: 123, port: 80, weight: 1, backup: false, down: false },
  { server_id: "123" },
);
