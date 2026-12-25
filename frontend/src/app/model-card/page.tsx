import { PublicBackdrop, PublicFooter, PublicHeader } from "@/components/shared/PublicChrome"
import { ModelCardLiveStatus } from "@/components/shared/ModelCardLiveStatus"
import { severityPillClass } from "@/lib/status"

type ModelFact = { label: string; value: string; note: string }

type ModelCard = {
  name: string
  summary: string
  caveat?: string
  facts: ModelFact[]
  limitations: string[]
}

const MODELS: ModelCard[] = [
  {
    name: "Diabetes risk model",
    summary: "Estimates diabetes risk from 21 health indicators a visitor or care team can answer without lab work.",
    facts: [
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
        note: "Measured on a stratified held-out test split (80/20) of the balanced dataset that the model never trained on. Because the test split is balanced (50/50), this figure is not directly comparable to performance on a real-world population.",
      },
      {
        label: "Explanations",
        value: "SHAP",
        note: "Predictions ship with SHAP feature attributions, so the factors behind a score can be inspected instead of trusted blindly.",
      },
    ],
    limitations: [
      "Trained on United States survey data (BRFSS 2015); performance on other populations has not been validated.",
      "Survey answers are self-reported, so noisy or inaccurate answers produce noisy scores.",
    ],
  },
  {
    name: "Heart disease risk model",
    summary: "Estimates heart disease risk from 16 survey-style health and lifestyle indicators.",
    facts: [
      {
        label: "Dataset",
        value: "CDC BRFSS 2020",
        note: "Behavioural Risk Factor Surveillance System survey data, 319,795 records, 16 input features per record.",
      },
      {
        label: "Selected model",
        value: "LightGBM",
        note: "Gradient-boosted decision trees, the same model family as the diabetes model.",
      },
      {
        label: "Measured performance",
        value: "AUC-ROC 0.8385",
        note: "Measured on a held-out test split of the BRFSS 2020 dataset that the model never trained on. This figure describes the heart disease task only; it says nothing about the other two models.",
      },
      {
        label: "Explanations",
        value: "SHAP",
        note: "Predictions ship with SHAP feature attributions, so the factors behind a score can be inspected instead of trusted blindly.",
      },
    ],
    limitations: [
      "Trained on United States survey data (BRFSS 2020); performance on other populations has not been validated.",
      "Survey answers are self-reported, and the model has no access to ECG, imaging or lab results a clinician would use.",
    ],
  },
  {
    name: "Chronic kidney disease risk model",
    summary: "Estimates chronic kidney disease risk from 15 inputs, most of them lab values from a blood and urine report.",
    caveat:
      "Small-data warning: this model was trained on only 400 records from a single hospital (UCI Chronic Kidney Disease dataset). Its held-out AUC was 1.00, but that was measured on just 100 test records from the same small dataset, so it must not be read as 100% accuracy in the real world. Until it is validated on larger, independent data, treat its scores with extra caution.",
    facts: [
      {
        label: "Dataset",
        value: "UCI CKD",
        note: "UCI Chronic Kidney Disease dataset: only 400 records collected at a single hospital, 15 input features per record, most of them lab values.",
      },
      {
        label: "Selected model",
        value: "LightGBM",
        note: "Gradient-boosted decision trees, the same model family as the diabetes and heart disease models.",
      },
      {
        label: "Measured performance",
        value: "AUC-ROC 1.00 on 100 records",
        note: "Measured on a held-out test split of 100 records from the same 400-record, single-hospital dataset. A perfect score on a test set this small and this homogeneous is expected to flatter the model; it is not evidence of perfect performance on new patients.",
      },
      {
        label: "Explanations",
        value: "SHAP",
        note: "Predictions ship with SHAP feature attributions, so the factors behind a score can be inspected instead of trusted blindly.",
      },
    ],
    limitations: [
      "Only 400 training records from one hospital: the model may not generalise to other hospitals, countries or patient populations, and it has not been externally validated.",
      "It needs lab values (blood urea, serum creatinine, haemoglobin, urine tests). Scores from typical placeholder values instead of a real lab report are correspondingly weaker.",
    ],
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
          Three trained models.
          <br />
          Documented honestly.
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-center leading-relaxed text-muted-foreground">
          This page states exactly what WhyRisk&apos;s models are, what data each was trained and measured on, and
          what they do not do. Figures here come from the project documentation and the held-out evaluations,
          nothing on this page is estimated or rounded up. Every score is a screening aid, not a diagnosis.
        </p>

        {MODELS.map((model) => (
          <section key={model.name} className="mt-12 border-t border-foreground/10 pt-8">
            <h2 className="font-sans text-2xl font-bold tracking-normal sm:text-3xl">{model.name}</h2>
            <p className="mt-2 max-w-[70ch] text-sm leading-relaxed text-muted-foreground">{model.summary}</p>
            {model.caveat && (
              <div className="mt-4 border border-[#D97706] bg-[#FDF0DC] px-4 py-3 text-[13.5px] leading-relaxed text-[#A85008]">
                <strong>{model.caveat}</strong>
              </div>
            )}
            <div className="mt-8 grid gap-x-10 gap-y-8 sm:grid-cols-2">
              {model.facts.map((fact) => (
                <div key={fact.label} className="border-l-2 border-brand-text/50 pl-5">
                  <p className="text-xs font-medium text-muted-foreground">{fact.label}</p>
                  <p className="mt-2 font-sans text-2xl font-bold tracking-normal">{fact.value}</p>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{fact.note}</p>
                </div>
              ))}
            </div>
            <h3 className="mt-8 text-xs font-medium text-muted-foreground">Limitations</h3>
            <ul className="mt-3 max-w-[70ch] list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
              {model.limitations.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ))}

        <ModelCardLiveStatus />

        <section className="mt-12 grid gap-x-10 gap-y-8 border-t border-foreground/10 pt-8 sm:grid-cols-2">
          <div>
            <h2 className="text-xs font-medium text-muted-foreground">What is real today</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
              <li>Three trained models: diabetes, heart disease and chronic kidney disease risk prediction.</li>
              <li>SHAP explanations are stored per prediction.</li>
              <li>A separate symptom checker that is a rule-based heuristic, not a trained model, and labelled as such in the product.</li>
            </ul>
          </div>
          <div>
            <h2 className="text-xs font-medium text-muted-foreground">Roadmap: not trained models</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
              <li>Stroke, hypertension, asthma and COPD are planned future models.</li>
              <li>They are listed so the scope is transparent: today, WhyRisk predicts diabetes, heart disease and chronic kidney disease risk.</li>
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
            <li>None of the three models has been validated on populations outside its training data; the kidney model in particular rests on only 400 records from a single hospital.</li>
            <li>A score is a screening estimate, not a diagnosis. False positives and false negatives occur.</li>
            <li>WhyRisk is an experimental clinical decision-support and research tool. It is not a certified medical device and does not replace professional diagnosis.</li>
          </ul>
        </section>
      </main>

      <PublicFooter />
    </div>
  )
}
