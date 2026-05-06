import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class DomainProvisioningService {
  private readonly logger = new Logger(DomainProvisioningService.name);

  /**
   * Auto-provision a tenant subdomain on Vercel so that
   * {slug}.salisverify.com resolves to the customer dashboard.
   *
   * Non-fatal: if env vars are missing or the API fails,
   * we log a warning but don't block tenant registration.
   */
  async provisionTenantDomain(slug: string): Promise<void> {
    const vercelToken = process.env.VERCEL_TOKEN;
    const projectId = process.env.VERCEL_CUSTOMER_DASHBOARD_PROJECT_ID;
    const baseDomain = process.env.BASE_DOMAIN || 'salisverify.com';

    if (!vercelToken || !projectId) {
      this.logger.warn(
        'Vercel domain provisioning not configured (missing VERCEL_TOKEN or VERCEL_CUSTOMER_DASHBOARD_PROJECT_ID) — skipping',
      );
      return;
    }

    const domain = `${slug}.${baseDomain}`;
    const url = `https://api.vercel.com/v10/projects/${projectId}/domains`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${vercelToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: domain }),
      });

      if (response.ok) {
        this.logger.log(`Vercel domain provisioned: ${domain}`);
        return;
      }

      // 409 = domain already exists — treat as success
      if (response.status === 409) {
        this.logger.log(`Vercel domain already exists: ${domain}`);
        return;
      }

      const errorBody = await response.text();
      this.logger.warn(
        `Failed to provision Vercel domain ${domain}: ${response.status} — ${errorBody}`,
      );
    } catch (error) {
      this.logger.warn(
        `Error provisioning Vercel domain ${domain}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
