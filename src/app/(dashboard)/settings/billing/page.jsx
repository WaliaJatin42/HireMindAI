"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, CreditCard, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageLoader } from "@/components/ui/rise-loader";

function formatMoney(cents) {
  if (!cents) return "$0";
  return `$${(cents / 100).toFixed(0)}`;
}

export default function BillingPage() {
  const [data, setData] = useState(null);
  const [interval, setInterval] = useState("MONTHLY");
  const [loading, setLoading] = useState(true);
  const [updatingCode, setUpdatingCode] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const loadBilling = useCallback(async () => {
    setErrorMessage("");
    const res = await fetch("/api/billing/status");
    const json = await res.json();
    if (!res.ok) {
      setErrorMessage(json.error?.message || "Could not load billing status.");
      setLoading(false);
      return;
    }
    setData(json.data);
    setInterval(json.data.subscription?.interval || "MONTHLY");
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      const params = new URLSearchParams(window.location.search);
      const checkoutStatus = params.get("checkout");
      const sessionId = params.get("session_id");

      if (checkoutStatus === "success") {
        const syncRes = await fetch("/api/billing/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(sessionId ? { sessionId } : {}),
        });
        const syncJson = await syncRes.json().catch(() => ({}));
        if (!active) return;
        if (syncRes.ok && syncJson.data?.synced) {
          setMessage(
            `Payment confirmed! Your workspace is now on the ${syncJson.data.subscription?.plan?.name || "upgraded"} plan.`,
          );
          window.history.replaceState({}, "", "/settings/billing");
        } else if (!syncRes.ok) {
          setErrorMessage(syncJson.error?.message || "Could not verify payment with Stripe.");
        }
      }

      const res = await fetch("/api/billing/status");
      const json = await res.json();
      if (!active) return;
      if (!res.ok) {
        setErrorMessage(json.error?.message || "Could not load billing status.");
        setLoading(false);
        return;
      }
      setData(json.data);
      setInterval(json.data.subscription?.interval || "MONTHLY");
      setLoading(false);
    }
    init();
    return () => {
      active = false;
    };
  }, []);

  async function onSyncStripe() {
    setSyncing(true);
    setErrorMessage("");
    setMessage("");
    try {
      const res = await fetch("/api/billing/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMessage(json.error?.message || "Could not sync billing status with Stripe.");
        return;
      }
      if (json.data?.synced) {
        setMessage(
          `Synced with Stripe! Active plan: ${json.data.subscription?.plan?.name || "updated"}.`,
        );
      } else {
        setMessage("Checked Stripe — no new completed checkout session found.");
      }
      await loadBilling();
    } finally {
      setSyncing(false);
    }
  }

  async function onSelectPlan(planCode) {
    setUpdatingCode(planCode);
    setMessage("");
    setErrorMessage("");
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planCode, interval }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMessage(json.error?.message || "Could not update plan.");
        return;
      }
      if (json.data.mode === "stripe" && json.data.checkoutUrl) {
        window.location.href = json.data.checkoutUrl;
        return;
      }
      setMessage(`Plan updated to ${planCode} (${interval.toLowerCase()}). No existing data was deleted.`);
      await loadBilling();
    } finally {
      setUpdatingCode("");
    }
  }

  if (loading) {
    return <PageLoader label="Loading subscription details…" />;
  }

  if (!data) {
    return <p className="text-destructive text-sm">{errorMessage || "Billing unavailable."}</p>;
  }

  const currentPlan = data.subscription?.plan;
  const activeJobLimit = currentPlan?.maxActiveJobs;
  const activeJobPct =
    activeJobLimit && activeJobLimit > 0
      ? Math.min(100, Math.round((data.usage.activeJobs / activeJobLimit) * 100))
      : 0;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <Badge className="bg-accent text-accent-foreground border-transparent">
            Module J · Subscription & Billing
          </Badge>
          <h1 className="text-3xl font-semibold tracking-tight">Plans & Usage</h1>
          <p className="text-muted-foreground text-sm">
            Current plan: <strong>{currentPlan?.name}</strong> ({data.subscription?.status})
            {!data.stripeConfigured ? " · Running in safe test checkout mode" : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data.stripeConfigured ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={syncing}
              onClick={onSyncStripe}
              className="gap-1.5"
            >
              <RefreshCw className={`size-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Syncing…" : "Sync with Stripe"}
            </Button>
          ) : null}

          <div className="bg-secondary flex rounded-lg p-1 text-xs">
            <button
              type="button"
              onClick={() => setInterval("MONTHLY")}
              className={`rounded-md px-3 py-1.5 font-medium ${
                interval === "MONTHLY" ? "bg-card shadow-sm" : "text-muted-foreground"
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setInterval("YEARLY")}
              className={`rounded-md px-3 py-1.5 font-medium ${
                interval === "YEARLY" ? "bg-card shadow-sm" : "text-muted-foreground"
              }`}
            >
              Yearly (save 20%)
            </button>
          </div>
        </div>
      </header>

      {errorMessage ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {errorMessage}
        </div>
      ) : null}
      {message ? (
        <div className="bg-success text-success-foreground rounded-lg px-4 py-3 text-sm">
          {message}
        </div>
      ) : null}

      {/* Usage meter */}
      <Card className="hm-glass">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Current usage ({data.usage.periodKey})</CardTitle>
          <CardDescription>
            Downgrades block creating or publishing new jobs above the cap without deleting data.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="font-medium">Active published jobs</span>
              <span className="tabular-nums text-muted-foreground">
                {data.usage.activeJobs} / {activeJobLimit ?? "∞"}
              </span>
            </div>
            <div className="bg-secondary h-2 rounded-full overflow-hidden">
              <div
                className="bg-primary h-full rounded-full"
                style={{ width: `${activeJobLimit ? activeJobPct : 10}%` }}
              />
            </div>
          </div>
          <div className="space-y-1 text-xs">
            <p className="font-medium">Candidates</p>
            <p className="text-2xl font-semibold tabular-nums">
              {data.usage.totalCandidates}
              <span className="text-muted-foreground text-xs font-normal">
                {" "}
                / {currentPlan?.maxCandidates ?? "∞"}
              </span>
            </p>
          </div>
          <div className="space-y-1 text-xs">
            <p className="font-medium">AI calls this month</p>
            <p className="text-2xl font-semibold tabular-nums">
              {data.usage.aiCallsThisMonth}
              <span className="text-muted-foreground text-xs font-normal">
                {" "}
                / {currentPlan?.maxAiCallsPerMonth ?? "∞"}
              </span>
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Plan cards */}
      <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {data.plans.map((plan) => {
          const isCurrent = plan.code === currentPlan?.code;
          const price =
            interval === "YEARLY" ? plan.yearlyPriceCents : plan.monthlyPriceCents;
          const features = Array.isArray(plan.features) ? plan.features : [];
          return (
            <Card
              key={plan.code}
              className={`hm-glass flex flex-col justify-between ${
                isCurrent ? "ring-2 ring-primary" : ""
              }`}
            >
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg">{plan.name}</CardTitle>
                  {isCurrent ? (
                    <Badge className="bg-accent text-accent-foreground border-transparent">
                      Current
                    </Badge>
                  ) : null}
                </div>
                <p className="text-3xl font-semibold tabular-nums">
                  {formatMoney(price)}
                  <span className="text-muted-foreground text-xs font-normal">
                    /{interval === "YEARLY" ? "yr" : "mo"}
                  </span>
                </p>
                <CardDescription className="text-xs">
                  {plan.maxActiveJobs ?? "Custom / unlimited"} active jobs
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col justify-between gap-4">
                <ul className="space-y-2 text-xs">
                  {features.map((f, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-primary" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                <Button
                  variant={isCurrent ? "outline" : "default"}
                  disabled={isCurrent || Boolean(updatingCode)}
                  onClick={() => onSelectPlan(plan.code)}
                  className="w-full"
                >
                  {isCurrent
                    ? "Active plan"
                    : updatingCode === plan.code
                      ? "Updating..."
                      : `Switch to ${plan.name}`}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </section>

      {/* Invoices & Payments */}
      <Card className="hm-glass">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <CreditCard className="size-4 text-primary" />
            Invoices & payment history
          </CardTitle>
        </CardHeader>
        <CardContent>
          {data.invoices.length === 0 ? (
            <p className="text-muted-foreground text-sm">No invoices issued yet.</p>
          ) : (
            <div className="divide-y">
              {data.invoices.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                >
                  <div>
                    <p className="font-medium">
                      {inv.stripeInvoiceId || inv.id} · {formatMoney(inv.amountCents)} {inv.currency}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {new Date(inv.issuedAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {inv.hostedUrl ? (
                      <a
                        href={inv.hostedUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-medium text-primary underline"
                      >
                        View invoice
                      </a>
                    ) : null}
                    <Badge className="bg-success text-success-foreground border-transparent">
                      {inv.status}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
