import { useState } from 'react'
import { Bot, BookOpen, Image as ImageIcon, Rocket, ShieldCheck, Wand2, X } from 'lucide-react'

interface Props {
  open: boolean
  onClose: () => void
}

type GuideTab = 'quickstart' | 'media' | 'tools' | 'ai_browser'

export function OutreachGuideModal({ open, onClose }: Props) {
  const [tab, setTab] = useState<GuideTab>('quickstart')
  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Campaign Studio & Outreach Guide"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-gray-200 overflow-hidden">
        <div className="flex items-center justify-between bg-brand-navy px-5 py-4 text-white">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-brand-gold" />
            <div>
              <h3 className="text-base font-bold">How Outreach &amp; Campaign Studio Works</h3>
              <p className="text-xs text-white/75">60-second guide for agents, brokers, and browser automation</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="rounded-lg p-1.5 text-white/80 hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1 border-b border-gray-100 bg-gray-50 px-4 py-2">
          {[
            { id: 'quickstart' as GuideTab, label: '1. Quick Start', icon: Rocket },
            { id: 'media' as GuideTab, label: '2. Photos & Videos', icon: ImageIcon },
            { id: 'tools' as GuideTab, label: '3. Free LLM & Canva', icon: Wand2 },
            { id: 'ai_browser' as GuideTab, label: '4. AI Browser Agents', icon: Bot },
          ].map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  tab === item.id ? 'bg-brand-navy text-white' : 'text-gray-600 hover:bg-gray-200/70'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            )
          })}
        </div>

        <div className="p-5 max-h-[65vh] overflow-y-auto space-y-4 text-sm text-gray-700 leading-relaxed">
          {tab === 'quickstart' && (
            <>
              <div className="space-y-3">
                <div className="rounded-xl border border-gray-100 bg-gray-50 p-3.5">
                  <p className="font-bold text-gray-900 text-xs uppercase tracking-wider mb-1">Step 1 · Create or Reuse a Campaign Pack</p>
                  <p className="text-xs">
                    A <strong>Campaign Pack</strong> holds your message, link, and photo/video in one place. Use <code className="rounded bg-white px-1">{'{{first_name}}'}</code> and Workspace fills each contact&apos;s real name automatically.
                  </p>
                </div>
                <div className="rounded-xl border border-gray-100 bg-gray-50 p-3.5">
                  <p className="font-bold text-gray-900 text-xs uppercase tracking-wider mb-1">Step 2 · Pick Contacts in Address Book or Mailing Lists</p>
                  <p className="text-xs">
                    Filter your contacts in <strong>Address Book</strong> (even 500–1,000 matches), select them, and click <strong>Start Outreach</strong>. Workspace automatically skips opted-out, archived, missing-phone, and recently-messaged contacts (cooldown).
                  </p>
                </div>
                <div className="rounded-xl border border-gray-100 bg-gray-50 p-3.5">
                  <p className="font-bold text-gray-900 text-xs uppercase tracking-wider mb-1">Step 3 · Tap → Send → Confirm (or Pause Anytime)</p>
                  <p className="text-xs">
                    In the <strong>Rapid-Send Runner</strong>, press <kbd className="rounded border bg-white px-1.5 py-0.5 font-mono text-[10px]">Space</kbd> to open Messages/WhatsApp/Email pre-filled, send in your app, then press <kbd className="rounded border bg-white px-1.5 py-0.5 font-mono text-[10px]">Enter</kbd> to log CRM history and jump straight to the next person. You can pause, edit the run, or switch channels anytime.
                  </p>
                </div>
              </div>
            </>
          )}

          {tab === 'media' && (
            <>
              <p className="text-xs text-gray-600">
                Phones and browsers block plain <code className="font-mono">sms:</code> and <code className="font-mono">wa.me</code> links from attaching binary files directly. Workspace gives you <strong>three reliable ways</strong> to send photos, flyers, and videos:
              </p>
              <div className="space-y-2.5 text-xs">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                  <p className="font-bold text-emerald-900">1. Best for SMS &amp; WhatsApp Links: Public Media Card Link (/m/...)</p>
                  <p className="mt-1 text-emerald-800">
                    In Step 2 of the Campaign Composer, turn on <strong>Public Link Card</strong> on any uploaded photo, video, or PDF, then click <strong>Insert into Message</strong>. Recipients see a rich preview thumbnail right inside iMessage/WhatsApp and can play full-HD video with zero sign-in required. Turn it off anytime to revoke access immediately.
                  </p>
                </div>
                <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3">
                  <p className="font-bold text-blue-900">2. Best on iPhone / Android: Share File + Text</p>
                  <p className="mt-1 text-blue-800">
                    In the Runner, tap <strong>Share File + Text</strong>. Your phone&apos;s native Share Sheet attaches the actual image/video file AND your personalized caption straight into Messages, WhatsApp, or Mail.
                  </p>
                </div>
                <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
                  <p className="font-bold text-gray-900">3. Best on Mac / Windows Desktop: Copy Image + Paste</p>
                  <p className="mt-1 text-gray-700">
                    Click <strong>Copy Image</strong> in the Runner, then press <kbd className="rounded border bg-white px-1 font-mono text-[10px]">Cmd+V</kbd> / <kbd className="rounded border bg-white px-1 font-mono text-[10px]">Ctrl+V</kbd> directly into WhatsApp Web, Apple Messages, or Gmail.
                  </p>
                </div>
              </div>
            </>
          )}

          {tab === 'tools' && (
            <>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs flex items-start gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-emerald-900">Zero Paid AI &amp; Strict Client Privacy</p>
                  <p className="text-emerald-800 mt-0.5">
                    Workspace never sends client names, phone numbers, or emails to external LLMs or Canva. Prompts keep literal <code className="font-mono">{'{{first_name}}'}</code> tokens and merge names privately inside Workspace.
                  </p>
                </div>
              </div>
              <ul className="list-disc pl-5 space-y-2 text-xs text-gray-700">
                <li><strong>Pick your free browser LLM:</strong> Go to <strong>Settings → Protocols &amp; LLM</strong> to choose ChatGPT, Claude, Gemini, or add your own Custom GPT / Perplexity URL.</li>
                <li><strong>Rotate variations:</strong> Ask your free LLM for 3 casual variations and paste them into <strong>Message Variations</strong> so 500 messages read naturally and avoid carrier spam filters.</li>
                <li><strong>Canva flyers:</strong> Paste any Brand Hub or personal Canva link in Step 2, then click <strong>Open in Canva</strong> — Workspace copies the listing facts to your clipboard automatically.</li>
              </ul>
            </>
          )}

          {tab === 'ai_browser' && (
            <>
              <p className="text-xs text-gray-600">
                The Rapid-Send Runner is built with a deterministic machine-readable contract for external AI browser controllers (Chrome AI, Operator, Claude for Chrome, Playwright, or <code className="font-mono">agent-browser</code>):
              </p>
              <div className="rounded-xl border border-gray-200 bg-slate-900 text-slate-100 p-3.5 font-mono text-[11px] space-y-1.5 overflow-x-auto">
                <p className="text-emerald-400">// 1. Read the entire current contact payload in one lookup:</p>
                <p>JSON.parse(document.getElementById(&apos;workspace-runner-state&apos;).textContent)</p>
                <p className="text-emerald-400 pt-1">// 2. Check deterministic readiness before clicking:</p>
                <p>[data-agent-surface=&quot;outreach-runner&quot;][data-agent-status=&quot;ready|launched|complete&quot;]</p>
                <p className="text-emerald-400 pt-1">// 3. Stable action selectors (never break on CSS changes):</p>
                <p>[data-agent-action=&quot;launch-channel&quot;] · [data-agent-action=&quot;download-media&quot;]</p>
                <p>[data-agent-action=&quot;confirm-sent&quot;] · [data-agent-action=&quot;skip-contact&quot;] · [data-agent-action=&quot;opt-out&quot;]</p>
              </div>
              <p className="text-xs text-gray-600">
                Inside any active run, click <strong>Copy AI Browser Prompt</strong> to copy a complete, safety-bounded instruction script (with pace-cap stops and human-confirmation rules) straight into your browser AI agent.
              </p>
            </>
          )}
        </div>

        <div className="flex justify-end border-t border-gray-100 bg-gray-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-brand-navy px-4 py-2 text-xs font-semibold text-white hover:bg-brand-navy-light"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  )
}
