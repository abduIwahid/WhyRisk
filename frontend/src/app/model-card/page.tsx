import { PublicBackdrop, PublicFooter, PublicHeader } from "@/components/shared/PublicChrome"
import { ModelCardLiveStatus } from "@/components/shared/ModelCardLiveStatus"
import { severityPillClass } from "@/lib/status"

const FACTS: { label: string; value: string; note: string }[] = [
  {
    label: "Dataset",
    value: "CDC BRFSS 2015",
    note: "Behavioural Risk Factor Surveillance System survey data, the balanced 50/50 training file of 70,692 records, 21 input features per record.",
  },
  {
    label: "Selected model",
    value: "LightGBM",
    note: "Gradient-boosted decision trees, chosen after comparing candidate models on the same data split.",
  },
  {
    label: "Measured performance",
    value: "AUC-ROC 0.8222",
    note: "Measured on a stratified held-out test split (80/20) of the balanced dataset that the model never trained on. Because the test split is balanced (50/50), this figure is not directly comparable to performance on a real-world population. Diabetes prediction only, this figure does not describe any other condition.",
  },
  {
    label: "Explanations",
    value: "SHAP",
    note: "Predictions ship with SHAP feature attributions, so the factors behind a score can be inspected instead of trusted blindly.",
  },
]

export default function ModelCardPage() {
  return (
    <div className="relative min-h-dvh overflow-hidden bg-background text-foreground">
      <PublicBackdrop photo="https://images.unsplash.com/photo-1682706841289-9d7ddf5eb999?fm=jpg&q=80&w=1600&auto=format&fit=crop" alt="Electrocardiogram heartbeat trace glowing on a dark monitor" />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-none focus:bg-brand-text focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>
      <PublicHeader />

      <main id="main-content" className="relative mx-auto max-w-4xl px-5 py-12">
        <p className="eyebrow text-center">Model card</p>
        <h1 className="mt-2 text-center font-sans text-4xl font-bold leading-tight sm:text-5xl">
          One trained model.
          <br />
          Documented honestly.
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-center leading-relaxed text-muted-foreground">
          This page states exactly what WhyRisk&apos;s model is, what data it was trained and measured on, and
          what it does not do. Figures here come from the project documentation and the held-out evaluation ,
          nothing on this page is estimated or rounded up.
        </p>

        <section className="mt-10 grid gap-x-10 gap-y-8 border-t border-foreground/10 pt-8 sm:grid-cols-2">
          {FACTS.map((fact) => (
            <div key={fact.label} className="border-l-2 border-brand-text/50 pl-5">
              <p className="text-xs font-medium text-muted-foreground">{fact.label}</p>
              <p className="mt-2 font-sans text-2xl font-bold tracking-normal">{fact.value}</p>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{fact.note}</p>
            </div>
          ))}
        </section>

        <ModelCardLiveStatus />

        <section className="mt-12 grid gap-x-10 gap-y-8 border-t border-foreground/10 pt-8 sm:grid-cols-2">
          <div>
            <h2 className="text-xs font-medium text-muted-foreground">What is real today</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
              <li>One trained model: diabetes risk prediction from the 21 BRFSS health indicators.</li>
              <li>SHAP explanations are stored per prediction.</li>
              <li>A separate symptom checker that is a rule-based heuristic, not a trained model, and labelled as such in the product.</li>
            </ul>
          </div>
          <div>
            <h2 className="text-xs font-medium text-muted-foreground">Roadmap: not trained models</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
              <li>Heart disease, stroke, chronic kidney disease, hypertension, asthma and COPD are planned future models.</li>
              <li>They are listed so the scope is transparent: today, WhyRisk predicts diabetes risk only.</li>
            </ul>
          </div>
        </section>

        <section className="mt-12 border-t border-foreground/10 pt-8">
          <h2 className="text-xs font-medium text-muted-foreground">How scores are banded</h2>
          <p className="mt-3 max-w-[70ch] text-sm leading-relaxed text-muted-foreground">
            Every score is placed in one of four severity bands, the same bands used everywhere in the app:
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className={`rounded-none border px-3 py-1.5 text-xs font-semibold ${severityPillClass.Low}`}>Low: under 0.20</span>
            <span className={`rounded-none border px-3 py-1.5 text-xs font-semibold ${severityPillClass.Moderate}`}>Moderate: 0.20 to 0.49</span>
            <span className={`rounded-none border px-3 py-1.5 text-xs font-semibold ${severityPillClass.High}`}>High: 0.50 to 0.79</span>
            <span className={`rounded-none border px-3 py-1.5 text-xs font-semibold ${severityPillClass.Critical}`}>Critical: 0.80 and above</span>
          </div>
        </section>

        <section className="mt-12 border-t border-foreground/10 pt-8">
          <h2 className="text-xs font-medium text-muted-foreground">Limitations</h2>
          <ul className="mt-3 max-w-[70ch] list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
            <li>The model was trained on United States survey data (BRFSS 2015); performance on other populations has not been validated.</li>
            <li>A score is a screening estimate, not a diagnosis. False positives and false negatives occur.</li>
            <li>WhyRisk is an experimental clinical decision-support and research tool. It is not a certified medical device and does not replace professional diagnosis.</li>
          </ul>
        </section>
      </main>

      <PublicFooter />
    </div>
  )
}
