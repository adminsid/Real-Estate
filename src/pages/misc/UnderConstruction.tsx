import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, BookOpen, CheckCircle2, ExternalLink, RotateCcw } from 'lucide-react'
import clsx from 'clsx'
import { Layout } from '@/components/layout/Layout'

const PRACTICE_QUESTIONS = [
  {
    q: 'Under New York Real Property Law Article 12-A, what is the penalty for practicing real estate without a license?',
    options: [
      'A misdemeanor, punishable by a fine of up to $1,000 and/or imprisonment up to one year',
      'A civil infraction with a warning letter',
      'A felony, carrying a minimum of two years in state prison',
      'A fine of $250 payable directly to the Department of State',
    ],
    answer: 0,
    explanation:
      'Section 442-e of the RPL states that any person violating Article 12-A is guilty of a misdemeanor, subject to a fine of up to $1,000 and/or imprisonment of up to one year.',
  },
  {
    q: 'Which New York state regulatory body is responsible for licensing real estate salespeople and brokers?',
    options: [
      'Division of Human Rights (DHR)',
      'Department of State (DOS) Division of Licensing Services',
      'New York State Association of REALTORS (NYSAR)',
      'Department of Financial Services (DFS)',
    ],
    answer: 1,
    explanation:
      'The NYS Department of State (DOS) Division of Licensing Services regulates and licenses real estate practitioners.',
  },
  {
    q: 'According to RPL §443, when must a licensee provide the written Agency Disclosure Form to a client?',
    options: [
      'At the time of formal contract signing',
      'Prior to closing of the transaction',
      'At first substantive contact with the consumer',
      'Within 3 business days of listing creation',
    ],
    answer: 2,
    explanation:
      'NYS RPL §443 mandates presentation of the disclosure form at first substantive contact with any prospective buyer, seller, tenant, or landlord in residential transactions.',
  },
  {
    q: 'What is the minimum experience required in New York State to qualify for a Real Estate Broker License?',
    options: [
      '1 year full-time as a salesperson',
      '2 years as a licensed salesperson or 3 years equivalent general real estate experience',
      '5 years managing commercial brokerage operations',
      'No experience required if completing the 152-hour course',
    ],
    answer: 1,
    explanation:
      'DOS requires 2 years of experience as a licensed real estate salesperson (or 3 years of equivalent experience) and a minimum qualifying point score.',
  },
  {
    q: 'Under New York State Fair Housing laws, which of the following is a protected class under NYS Executive Law §296 that is NOT explicitly covered by the federal Fair Housing Act?',
    options: [
      'Race and Color',
      'Familial Status',
      'Lawful Source of Income (e.g., Section 8 vouchers)',
      'Religion',
    ],
    answer: 2,
    explanation:
      'NYS law prohibits housing discrimination based on Lawful Source of Income (including Section 8 / Housing Choice Vouchers), age, marital status, and sexual orientation.',
  },
]

const STUDY_MODULES = [
  {
    title: 'Real Estate Finance & Mortgages',
    desc: 'FHA/VA underwriting, amortization schedules, title insurance, and New York closing disclosures.',
  },
  {
    title: 'Brokerage Office Management',
    desc: 'Escrow accounting, commingling prohibitions, salesperson supervision, and record retention.',
  },
  {
    title: 'Commercial & Investment Properties',
    desc: 'Cap rate calculations, NOI analysis, commercial lease structures, and 1031 exchanges.',
  },
  {
    title: 'New York License Law & Fair Housing',
    desc: 'Article 12-A regulations, DOS compliance, RPL §443 disclosures, and NYS Executive Law §296.',
  },
]

export function BrokerCoursePage() {
  const [activeQuestion, setActiveQuestion] = useState(0)
  const [selectedOption, setSelectedOption] = useState<number | null>(null)
  const [score, setScore] = useState(0)
  const [showResult, setShowResult] = useState(false)
  const [answered, setAnswered] = useState(false)

  const handleSelectOption = (idx: number) => {
    if (answered) return
    setSelectedOption(idx)
    setAnswered(true)
    if (idx === PRACTICE_QUESTIONS[activeQuestion].answer) {
      setScore((prev) => prev + 1)
    }
  }

  const handleNext = () => {
    if (activeQuestion + 1 < PRACTICE_QUESTIONS.length) {
      setActiveQuestion((prev) => prev + 1)
      setSelectedOption(null)
      setAnswered(false)
    } else {
      setShowResult(true)
    }
  }

  const handleRestart = () => {
    setActiveQuestion(0)
    setSelectedOption(null)
    setScore(0)
    setShowResult(false)
    setAnswered(false)
  }

  const currentQ = PRACTICE_QUESTIONS[activeQuestion]

  return (
    <Layout title="NY Broker License Course">
      <div className="space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-ws-border pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-ws-md border border-ws-border bg-ws-primary-soft text-ws-primary">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold tracking-tight text-ws-ink-strong">
                NY Broker Exam Prep &amp; Study Guide
              </h2>
              <p className="text-sm text-ws-ink-muted">
                152-hour curriculum focus areas and NYS Department of State practice exam simulator.
              </p>
            </div>
          </div>
          <Link
            to="/learning/academy"
            className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Learning Hub
          </Link>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Practice Simulator */}
          <div className="lg:col-span-2 rounded-ws-lg border border-ws-border bg-ws-surface p-6 shadow-2xs space-y-5">
            <div className="flex items-center justify-between border-b border-ws-border-subtle pb-3">
              <h3 className="text-sm font-bold text-ws-ink-strong">DOS Exam Practice Simulator</h3>
              <span className="rounded-full bg-ws-subtle border border-ws-border px-2.5 py-0.5 text-xs font-semibold text-ws-ink-secondary tabular-nums">
                {showResult
                  ? 'Complete'
                  : `Question ${activeQuestion + 1} of ${PRACTICE_QUESTIONS.length}`}
              </span>
            </div>

            {showResult ? (
              <div className="py-8 text-center space-y-4">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="h-7 w-7" />
                </div>
                <div>
                  <h4 className="text-lg font-bold text-ws-ink-strong">
                    Score: {score} / {PRACTICE_QUESTIONS.length} (
                    {Math.round((score / PRACTICE_QUESTIONS.length) * 100)}%)
                  </h4>
                  <p className="text-xs text-ws-ink-muted mt-1">
                    {score >= 4
                      ? 'Strong command of New York Real Property Law.'
                      : 'Review Article 12-A, RPL §443, and NYS Fair Housing modules and try again.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRestart}
                  className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-4 py-2 text-xs font-semibold text-white hover:bg-ws-primary-hover cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Retake Practice Quiz
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-sm font-semibold text-ws-ink-strong leading-relaxed">
                  {currentQ.q}
                </p>

                <div className="space-y-2.5">
                  {currentQ.options.map((opt, idx) => {
                    const isSelected = selectedOption === idx
                    const isCorrect = idx === currentQ.answer
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleSelectOption(idx)}
                        disabled={answered}
                        className={clsx(
                          'w-full rounded-ws-md border p-3.5 text-left text-xs font-medium transition-colors cursor-pointer disabled:cursor-default',
                          !answered &&
                            'border-ws-border bg-ws-surface text-ws-ink-secondary hover:bg-ws-hover',
                          answered &&
                            isCorrect &&
                            'border-emerald-300 bg-emerald-50 text-emerald-900 font-semibold',
                          answered &&
                            isSelected &&
                            !isCorrect &&
                            'border-red-300 bg-red-50 text-red-900',
                          answered &&
                            !isSelected &&
                            !isCorrect &&
                            'border-ws-border-subtle bg-ws-subtle/40 text-ws-ink-muted opacity-70',
                        )}
                      >
                        {opt}
                      </button>
                    )
                  })}
                </div>

                {answered && (
                  <div className="rounded-ws-md border border-ws-border bg-ws-subtle/70 p-4 text-xs text-ws-ink-secondary leading-relaxed">
                    <strong className="text-ws-ink-strong">Explanation: </strong>
                    {currentQ.explanation}
                  </div>
                )}

                {answered && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleNext}
                      className="rounded-ws-sm bg-ws-primary px-4 py-2 text-xs font-semibold text-white hover:bg-ws-primary-hover cursor-pointer"
                    >
                      {activeQuestion + 1 < PRACTICE_QUESTIONS.length
                        ? 'Next Question →'
                        : 'View Results'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Study Modules */}
          <div className="rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xs space-y-4">
            <h3 className="text-sm font-bold text-ws-ink-strong">Core Study Modules</h3>
            <div className="space-y-3">
              {STUDY_MODULES.map((mod) => (
                <div
                  key={mod.title}
                  className="rounded-ws-md border border-ws-border-subtle bg-ws-subtle/60 p-3.5"
                >
                  <p className="text-xs font-bold text-ws-ink-strong">{mod.title}</p>
                  <p className="text-[11px] text-ws-ink-muted mt-1 leading-relaxed">{mod.desc}</p>
                </div>
              ))}
            </div>
            <a
              href="https://dos.ny.gov/real-estate-broker"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-ws-link hover:underline"
            >
              NYS DOS Broker Licensing Guide <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </div>
    </Layout>
  )
}
