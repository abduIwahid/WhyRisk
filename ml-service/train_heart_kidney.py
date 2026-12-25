import json, os
import joblib, numpy as np, pandas as pd
from lightgbm import LGBMClassifier
from sklearn.metrics import roc_auc_score, accuracy_score, recall_score, precision_score, f1_score, confusion_matrix
from sklearn.model_selection import train_test_split

OUT = os.path.expanduser("~/workspace/whyrisk-heart-kidney/artifacts"); os.makedirs(OUT, exist_ok=True)
def metrics(y, p):
    pred = (p >= 0.5).astype(int)
    return {"auc_roc": round(float(roc_auc_score(y, p)),4), "accuracy": round(float(accuracy_score(y,pred)),4),
            "recall": round(float(recall_score(y,pred)),4), "precision": round(float(precision_score(y,pred,zero_division=0)),4),
            "f1": round(float(f1_score(y,pred)),4), "confusion_matrix": confusion_matrix(y,pred).tolist()}

# ---- Heart: CDC BRFSS 2020 ----
h = pd.read_csv(os.path.expanduser("~/workspace/whyrisk-heart-kidney/data/2020/heart_2020_cleaned.csv"))
yn = {"Yes":1,"No":0}
age_order = ["18-24","25-29","30-34","35-39","40-44","45-49","50-54","55-59","60-64","65-69","70-74","75-79","80 or older"]
gen_order = {"Excellent":1,"Very good":2,"Good":3,"Fair":4,"Poor":5}
diab_order = {"No":0,"No, borderline diabetes":1,"Yes (during pregnancy)":1,"Yes":2}
H = pd.DataFrame({
 "BMI":h.BMI, "Smoking":h.Smoking.map(yn), "AlcoholDrinking":h.AlcoholDrinking.map(yn),
 "Stroke":h.Stroke.map(yn), "PhysicalHealth":h.PhysicalHealth, "MentalHealth":h.MentalHealth,
 "DiffWalking":h.DiffWalking.map(yn), "Sex":(h.Sex=="Male").astype(int),
 "AgeCategory":h.AgeCategory.map({a:i+1 for i,a in enumerate(age_order)}),
 "Diabetic":h.Diabetic.map(diab_order), "PhysicalActivity":h.PhysicalActivity.map(yn),
 "GenHealth":h.GenHealth.map(gen_order), "SleepTime":h.SleepTime, "Asthma":h.Asthma.map(yn),
 "KidneyDisease":h.KidneyDisease.map(yn), "SkinCancer":h.SkinCancer.map(yn)})
y = h.HeartDisease.map(yn)
Xtr,Xte,ytr,yte = train_test_split(H,y,test_size=0.2,random_state=42,stratify=y)
m = LGBMClassifier(n_estimators=400, learning_rate=0.05, num_leaves=31, class_weight="balanced", random_state=42, verbose=-1)
m.fit(Xtr,ytr); p = m.predict_proba(Xte)[:,1]
meta = {"disease":"heart","model_name":"LightGBM","version":"1.0.0","features":list(H.columns),
 "dataset":"CDC BRFSS 2020 (Personal Key Indicators of Heart Disease)","records":int(len(H)),
 "positive_rate":round(float(y.mean()),4),"metrics":metrics(yte,p),
 "notes":"Self-reported coronary heart disease / MI. Race excluded from features. Screening aid, not diagnosis."}
joblib.dump(m, f"{OUT}/heart_model.joblib"); json.dump(meta, open(f"{OUT}/heart_metadata.json","w"), indent=2)
print("HEART", meta["metrics"], "n=",len(H))

# ---- Kidney: UCI CKD 336 ----
k = pd.read_csv(os.path.expanduser("~/workspace/whyrisk-heart-kidney/data/ckd_uci336.csv"))
k["class"] = k["class"].astype(str).str.strip()
feats = ["age","bp","sg","al","su","bgr","bu","sc","hemo","htn","dm","cad","appet","pe","ane"]
K = k[feats].copy()
for c in ["htn","dm","cad","pe","ane"]: K[c] = K[c].map({"yes":1,"no":0})
K["appet"] = K["appet"].map({"good":1,"poor":0})
for c in K.columns: K[c] = pd.to_numeric(K[c], errors="coerce")
y = (k["class"]=="ckd").astype(int)
Xtr,Xte,ytr,yte = train_test_split(K,y,test_size=0.25,random_state=42,stratify=y)
medians = Xtr.median()
m2 = LGBMClassifier(n_estimators=300, learning_rate=0.05, num_leaves=15, max_depth=4, random_state=42, verbose=-1)
m2.fit(Xtr.fillna(medians),ytr); p2 = m2.predict_proba(Xte.fillna(medians))[:,1]
# 5-fold CV AUC for honesty on tiny data
from sklearn.model_selection import StratifiedKFold, cross_val_predict
cvp = cross_val_predict(LGBMClassifier(n_estimators=300,learning_rate=0.05,num_leaves=15,max_depth=4,random_state=42,verbose=-1),
                        K.fillna(K.median()), y, cv=StratifiedKFold(5,shuffle=True,random_state=42), method="predict_proba")[:,1]
meta2 = {"disease":"kidney","model_name":"LightGBM","version":"1.0.0","features":feats,
 "dataset":"UCI Chronic Kidney Disease (id 336), hospital data, Tamil Nadu, India","records":int(len(K)),
 "positive_rate":round(float(y.mean()),4),"metrics":metrics(yte,p2),
 "cv_auc_roc_5fold":round(float(roc_auc_score(y,cvp)),4),
 "medians":{c:float(medians[c]) for c in feats},
 "notes":"Only 400 records, single hospital, lab values required for several features. Small-data model: treat as screening aid only, not diagnosis."}
joblib.dump(m2, f"{OUT}/kidney_model.joblib"); json.dump(meta2, open(f"{OUT}/kidney_metadata.json","w"), indent=2)
print("KIDNEY", meta2["metrics"], "cv_auc", meta2["cv_auc_roc_5fold"], "n=",len(K))
for f in os.listdir(OUT): print(f, os.path.getsize(f"{OUT}/{f}"))
