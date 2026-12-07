import { useState } from 'react';
import { Check, Clock, Crown, ShieldAlert } from 'lucide-react';
import type { SafeUser, VipPlanId, VipRequest, WebsiteSettings } from '../types/cinema';

interface VipViewProps {
  user: SafeUser | null;
  settings: WebsiteSettings;
  myVipRequests: VipRequest[];
  onSubmitRequest: (
    plan: VipPlanId,
    paymentReference: string,
    notes: string,
  ) => Promise<VipRequest>;
  onOpenAuth: () => void;
}

const VIP_PLANS: {
  id: VipPlanId;
  name: string;
  priceLabel: string;
  durationLabel: string;
  features: string[];
}[] = [
  {
    id: 'monthly',
    name: 'Monthly VIP',
    priceLabel: '3,000 RWF',
    durationLabel: '30 Days Access',
    features: [
      'Unlock all VIP Agasobanuye movies & series',
      '1080p HD & 480p Data Saver streaming',
      'Early access to new Kinyarwanda releases',
    ],
  },
  {
    id: 'quarterly',
    name: 'Quarterly VIP',
    priceLabel: '8,000 RWF',
    durationLabel: '90 Days Access',
    features: [
      'Everything in Monthly VIP',
      'Full VIP series seasons unlocked',
      'Priority request support via WhatsApp',
    ],
  },
  {
    id: 'annual',
    name: 'Annual VIP',
    priceLabel: '28,000 RWF',
    durationLabel: '365 Days Access',
    features: [
      'Full-year unlimited VIP catalog access',
      'All upcoming 2026–2027 VIP premieres',
      'Dedicated member support',
    ],
  },
];

export function VipView({
  user,
  settings,
  myVipRequests,
  onSubmitRequest,
  onOpenAuth,
}: VipViewProps) {
  const [selectedPlan, setSelectedPlan] = useState<VipPlanId>('monthly');
  const [paymentReference, setPaymentReference] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await onSubmitRequest(selectedPlan, paymentReference, notes);
      setPaymentReference('');
      setNotes('');
      setFeedback('VIP request submitted. An administrator will review and activate your membership shortly.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] pb-16">
      <div className="mx-auto max-w-[1440px] px-4 pt-8 sm:px-6 lg:px-10">
        <div className="border-b border-white/10 pb-6">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-400">
            <Crown className="h-4 w-4" aria-hidden="true" />
            <span>KEGAFILMS.NET VIP Membership</span>
          </div>
          <h1 className="font-display mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Unlock VIP Kinyarwanda Releases
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-zinc-400">
            {settings.vipNoticeText}
          </p>
        </div>

        {/* Current Membership Status Banner */}
        {user && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#121216] p-5">
            <div>
              <p className="text-xs font-medium text-zinc-400">Your Account Status</p>
              <p className="font-display mt-1 text-lg font-bold text-white">
                {user.vipStatus === 'active'
                  ? `Active VIP (${user.vipPlan ?? 'Member'})`
                  : user.vipStatus === 'pending'
                    ? 'VIP Request Pending Admin Approval'
                    : user.vipStatus === 'rejected'
                      ? 'Previous Request Not Approved'
                      : 'Standard Free Account'}
              </p>
            </div>
            {user.vipStatus === 'active' && user.vipExpiresAt && (
              <p className="text-xs text-emerald-400 tabular-nums">
                Valid until {new Date(user.vipExpiresAt).toLocaleDateString()}
              </p>
            )}
          </div>
        )}

        {/* VIP Plans Grid */}
        <div className="mt-8 grid gap-5 lg:grid-cols-3">
          {VIP_PLANS.map((plan) => {
            const selected = selectedPlan === plan.id;
            return (
              <button
                key={plan.id}
                type="button"
                onClick={() => setSelectedPlan(plan.id)}
                className={`flex flex-col justify-between rounded-2xl border p-6 text-left transition-colors ${
                  selected
                    ? 'border-red-500 bg-red-600/10'
                    : 'border-white/10 bg-[#121216] hover:border-white/25'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg font-bold text-white">{plan.name}</h2>
                    <span className="text-xs font-medium text-zinc-400">{plan.durationLabel}</span>
                  </div>
                  <p className="font-display mt-3 text-3xl font-extrabold text-white tabular-nums">
                    {plan.priceLabel}
                  </p>
                  <ul className="mt-5 space-y-2.5 text-xs text-zinc-300 sm:text-sm">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-red-500" aria-hidden="true" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 border-t border-white/10 pt-4 text-xs font-semibold text-red-400">
                  {selected ? 'Selected Plan' : 'Select This Plan'}
                </div>
              </button>
            );
          })}
        </div>

        {/* Membership Request Form & History */}
        <div className="mt-8 grid gap-8 lg:grid-cols-12">
          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-2xl border border-white/10 bg-[#121216] p-6 lg:col-span-7"
          >
            <h2 className="font-display text-xl font-bold text-white">
              Submit VIP Activation Request
            </h2>
            <p className="text-xs leading-relaxed text-zinc-400">
              After sending your contribution or confirming via{' '}
              <a
                href={settings.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-red-400 underline"
              >
                WhatsApp Support
              </a>
              , enter your transaction reference below. An administrator manually verifies and activates VIP access.
            </p>

            {!user && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
                <div className="flex items-center gap-2.5 text-xs text-amber-200">
                  <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Please sign in or register an account before requesting VIP access.</span>
                </div>
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500"
                >
                  Sign In / Register
                </button>
              </div>
            )}

            <label className="block">
              <span className="text-xs font-medium text-zinc-400">Selected Plan</span>
              <select
                value={selectedPlan}
                onChange={(e) => setSelectedPlan(e.target.value as VipPlanId)}
                className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white focus:border-red-600 focus:outline-none"
              >
                {VIP_PLANS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.priceLabel})
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-medium text-zinc-400">
                Payment Reference / Mobile Money ID / Phone
              </span>
              <input
                type="text"
                required
                minLength={3}
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                placeholder="e.g. TXN-884920 or +250 7..."
                className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white focus:border-red-600 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-zinc-400">Additional Notes (optional)</span>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Any helpful confirmation details..."
                className="mt-1 w-full rounded-lg border border-white/15 bg-[#09090B] p-3 text-sm text-white focus:border-red-600 focus:outline-none"
              />
            </label>

            {feedback && <p className="text-xs font-medium text-emerald-400">{feedback}</p>}
            {errorMsg && <p className="text-xs font-medium text-red-400">{errorMsg}</p>}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-red-600 text-sm font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50"
            >
              <Crown className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? 'Submitting...' : user ? 'Submit VIP Request' : 'Sign In to Request VIP'}</span>
            </button>
          </form>

          {/* Request History */}
          <div className="rounded-2xl border border-white/10 bg-[#121216] p-6 lg:col-span-5">
            <h2 className="font-display text-lg font-bold text-white">Your VIP Requests</h2>
            {myVipRequests.length === 0 ? (
              <p className="mt-3 text-xs text-zinc-400">
                No VIP membership requests submitted on this account yet.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {myVipRequests.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-xl border border-white/10 bg-[#09090B] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white capitalize">
                        {req.plan} Plan
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold capitalize ${
                          req.status === 'approved'
                            ? 'text-emerald-400'
                            : req.status === 'rejected'
                              ? 'text-red-400'
                              : 'text-amber-400'
                        }`}
                      >
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {req.status}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-xs text-zinc-400">
                      Ref: {req.paymentReference}
                    </p>
                    <p className="mt-1 text-[11px] text-zinc-500">
                      Submitted {new Date(req.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
