/**
 * The certificates of the domains of a site, for `forge sites apply` and
 * `forge load-balancer apply`: keep an active one, activate an installed one, or request one.
 */

import type { CertificateAttributes } from "@studiometa/forge-api";
import {
  activateCertificate,
  createCertificate,
  listCertificates,
  listDomains,
} from "@studiometa/forge-core";

import type { CliExecutorContext } from "../../../context.ts";
import { ApplyError } from "../../../errors.ts";
import type { Domain, Site } from "./plan.ts";
import type { CERTIFICATE_TYPES } from "./site-file.ts";

export type Certificate = CertificateAttributes & { id: number };
export type CertificateType = (typeof CERTIFICATE_TYPES)[number];

/**
 * The certificates of each domain that is on Forge, by domain name in lower case, with the ID of
 * the domain. A domain that is not on Forge yet is absent.
 */
export type DomainCertificates = Record<string, { domainId: number; certificates: Certificate[] }>;

/** A domain that is not on Forge yet gets its ID when apply creates the certificate. */
export type CertificateChange =
  | { action: "create-certificate"; domain: string; type: CertificateType }
  | { action: "activate-certificate"; domain: string; domainId: number; id: number };

/**
 * The settings of each type for the certificate request, the defaults of `forge certificates create`.
 * The OpenAPI spec says that they are optional, but Forge refuses a request without them.
 */
const CERTIFICATE_SETTINGS = {
  letsencrypt: { letsencrypt: { verification_method: "http-01", key_type: "ecdsa" } },
} as const satisfies Record<CertificateType, object>;

/** The domain names of a file, each once, without case. */
export function uniqueDomains(names: string[]): string[] {
  const unique: string[] = [];
  for (const name of names) {
    if (!unique.some((other) => other.toLowerCase() === name.toLowerCase())) unique.push(name);
  }
  return unique;
}

/**
 * Plan a certificate for each domain: keep an active one, activate the last installed one of the
 * type, and request one when the domain has none. A request that failed (often a DNS that does
 * not point to the server yet) is requested again only with `force`, because Let's Encrypt limits
 * the failed requests.
 */
export function planCertificates(
  names: string[],
  type: CertificateType,
  records: DomainCertificates | undefined,
  force: boolean,
): { changes: CertificateChange[]; warnings: string[] } {
  const changes: CertificateChange[] = [];
  const warnings: string[] = [];

  for (const name of uniqueDomains(names)) {
    const record = records?.[name.toLowerCase()];
    if (!record) {
      changes.push({ action: "create-certificate", domain: name, type });
      continue;
    }
    const active = record.certificates.find((certificate) => certificate.active);
    if (active) {
      if (active.type !== type) {
        warnings.push(`Domain ${name} has an active ${active.type} certificate: apply keeps it.`);
      }
      continue;
    }
    const latest = record.certificates
      .filter((certificate) => certificate.type === type && certificate.status !== "removing")
      .toSorted((a, b) => a.id - b.id)
      .at(-1);
    if (latest?.status === "installed") {
      changes.push({
        action: "activate-certificate",
        domain: name,
        domainId: record.domainId,
        id: latest.id,
      });
    } else if (latest && !latest.status.startsWith("failed")) {
      warnings.push(`The certificate of ${name} is ${latest.status} on Forge.`);
    } else if (latest && !force) {
      warnings.push(
        `The certificate of ${name} failed on Forge: check that the DNS of ${name} points to the server, then run apply with --force to request it again.`,
      );
    } else {
      changes.push({ action: "create-certificate", domain: name, type });
    }
  }
  return { changes, warnings };
}

/** One line for a change of certificate, for human output. */
export function describeCertificateChange(change: CertificateChange): string {
  return change.action === "create-certificate"
    ? `+ request ${change.type} certificate for ${change.domain}`
    : `~ activate certificate ${change.id} of ${change.domain}`;
}

/** The certificates of each of these domains that is on Forge. */
export async function readCertificates(
  names: string[],
  serverId: string,
  site: Site,
  domains: Domain[],
  ctx: CliExecutorContext,
): Promise<DomainCertificates> {
  const records: DomainCertificates = {};
  for (const name of uniqueDomains(names)) {
    const domain = domains.find((item) => item.name.toLowerCase() === name.toLowerCase());
    if (!domain) continue;
    const params = { server_id: serverId, site_id: String(site.id), domain_id: String(domain.id) };
    records[name.toLowerCase()] = {
      domainId: domain.id,
      certificates: (await listCertificates(params, ctx)).data,
    };
  }
  return records;
}

function isCertificateChange(change: { action: string }): change is CertificateChange {
  return change.action === "create-certificate" || change.action === "activate-certificate";
}

/**
 * Request and activate the certificates of a plan. A domain that apply added in this run gets its
 * ID from the domains of the site. Forge installs a new certificate later and activates it.
 */
export async function applyCertificates(
  changes: Array<{ action: string }>,
  serverId: string,
  site: Site,
  ctx: CliExecutorContext,
  onChange?: (change: CertificateChange) => void,
): Promise<void> {
  const certificateChanges = changes.filter(isCertificateChange);
  if (certificateChanges.length === 0) return;
  const params = { server_id: serverId, site_id: String(site.id) };
  const domains = certificateChanges.some((change) => change.action === "create-certificate")
    ? (await listDomains(params, ctx)).data
    : [];

  for (const change of certificateChanges) {
    onChange?.(change);
    if (change.action === "activate-certificate") {
      await activateCertificate(
        { ...params, domain_id: String(change.domainId), id: String(change.id) },
        ctx,
      );
      continue;
    }
    const domain = domains.find((item) => item.name.toLowerCase() === change.domain.toLowerCase());
    if (!domain) {
      throw new ApplyError(`Domain ${change.domain} is not on the site ${site.name}`, [
        "Run apply again once Forge lists the domain",
      ]);
    }
    await createCertificate(
      {
        ...params,
        domain_id: String(domain.id),
        type: change.type,
        ...CERTIFICATE_SETTINGS[change.type],
      },
      ctx,
    );
  }
}
