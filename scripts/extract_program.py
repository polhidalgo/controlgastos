"""Read the S&C program workbook and write an English JSON data file for the app.

Usage: python3 -I extract_program.py <program.xlsx> <out.json>
"""
import json
import re
import sys

import openpyxl

XLSX, OUT = sys.argv[1], sys.argv[2]

MESO = {
    "M1 · Fuerza base": "M1 · Base strength",
    "M2 · Fuerza máxima": "M2 · Max strength",
    "M3 · Potencia y velocidad": "M3 · Power & speed",
}

BLOCK = {
    "Calentamiento": "Warm-up",
    "Core": "Core",
    "Pliometría ligera": "Light plyometrics",
    "Halterofilia": "Weightlifting",
    "Fuerza principal": "Main strength",
    "Salto de contraste": "Contrast jump",
    "Superserie empuje + tirón": "Push + pull superset",
    "Accesorio + cuello": "Accessory + neck",
    "Brazos": "Arms",
    "Pliometría (bloque)": "Plyometric block",
    "Unilateral": "Unilateral",
    "Agarre (al final)": "Grip (last)",
    "Balón medicinal": "Med ball",
    "Fuerza secundaria": "Secondary strength",
    "Femoral": "Hamstrings",
    "Superserie empuje + tirón + cuello": "Push + pull + neck superset",
    "Brazos y antebrazo (al final)": "Arms & forearms (last)",
    "Core colgado": "Hanging core",
    "Contraste tren superior": "Upper-body contrast",
}

EXERCISE = {
    "Air bike / remo / ski: 3 min solo respiración nasal": "Air bike / row / ski: 3 min nasal breathing only",
    "High Pull + Hang Snatch + Overhead Squat (complejo)": "High Pull + Hang Snatch + Overhead Squat (complex)",
    "Neck ISO: isométrico en banco (frente y nuca)": "Neck ISO: bench isometric (front & back)",
    "Flexión lateral de cuello con banda": "Banded Neck Lateral Flexion",
    "Paseo del granjero": "Farmer's Walk",
    "Cargada de potencia colgada (hang power clean)": "Hang Power Clean",
    "Flexo-extensión de cuello con disco o Strong Neck (flexión, extensión y laterales)":
        "Neck Flexion/Extension, plate or Strong Neck (flexion, extension, lateral)",
    "Hang Power Snatch + Hang Snatch (complejo)": "Hang Power Snatch + Hang Snatch (complex)",
    "Push press con barra": "Barbell Push Press",
    "Cargada de potencia desde el suelo (power clean)": "Power Clean (from the floor)",
    "Jump squat con barra (balístico)": "Barbell Jump Squat (ballistic)",
}

INTENSITY = {
    "Ritmo duro (80–90 %)": "Hard pace (80–90%)",
    "Suave": "Easy",
    "Light tier: contacto corto": "Light tier: short contact",
    "Técnica: barra rápida": "Technique: fast bar",
    "Máxima intención": "Max intent",
    "RPE 7 · 3 s de bajada": "RPE 7 · 3 s lowering",
    "RPE 8 · 3 s de bajada": "RPE 8 · 3 s lowering",
    "Con apoyo de manos": "Hands supported",
    "Controlado": "Controlled",
    "Light tier": "Light tier",
    "Medium tier": "Medium tier",
    "Deep tier": "Deep tier",
    "Máxima distancia": "Max distance",
    "Pesado": "Heavy",
    "Técnica": "Technique",
    "RPE 8 · con banda si hace falta": "RPE 8 · band-assisted if needed",
    "Peso corporal": "Bodyweight",
    "RPE 8 · supino al subir, prono al bajar": "RPE 8 · supinated up, pronated down",
    "Carga ligera": "Light load",
    "Menos apoyo": "Less support",
    "RPE 8 · lastradas": "RPE 8 · weighted",
    "RPE 8,5 · lastradas": "RPE 8.5 · weighted",
    "RPE 9 · lastradas": "RPE 9 · weighted",
    "RPE 8 · lastrados": "RPE 8 · weighted",
    "Sin manos": "No hands",
    "Más tensión de banda": "More band tension",
    "Ping: máxima altura": "Ping: max height",
    "Intensivo": "Intensive",
    "Intensivo: más altura": "Intensive: more height",
    "Caída de 30 cm": "30 cm drop",
    "Caída de 30–40 cm": "30–40 cm drop",
    "Caída de 40 cm": "40 cm drop",
    "Caída de 40–50 cm": "40–50 cm drop",
    "RPE 8 · explosivo": "RPE 8 · explosive",
    "RPE 8–9 · explosivo": "RPE 8–9 · explosive",
    "RPE 7–8 · explosivo": "RPE 7–8 · explosive",
    "Agarre reactivo": "Reactive grip",
    "Sube la carga poco a poco": "Add load gradually",
    "RPE 8 · agarre neutro": "RPE 8 · neutral grip",
    "RPE 8 · agarre prono": "RPE 8 · pronated grip",
    "RPE 8 · si no salen, excéntricas de 5 s": "RPE 8 · if you can't, 5 s eccentrics",
    "Rápido y controlado": "Fast and controlled",
    "RPE 8 · máxima velocidad": "RPE 8 · max bar speed",
    "RPE 7 · máxima velocidad": "RPE 7 · max bar speed",
    "RPE 7–8 · máxima velocidad": "RPE 7–8 · max bar speed",
    "Máxima velocidad": "Max speed",
    "Explosivas": "Explosive",
    "Explosivas, lastre ligero": "Explosive, light weight",
    "Piernas estiradas o con disco": "Legs straight or with a plate",
    "Rápido": "Fast",
    "Alta intensidad": "High intensity",
    "Máxima altura": "Max height",
    "RPE 8 · straps permitidas": "RPE 8 · straps allowed",
    "Para 5 s antes del fallo": "Stop 5 s before failure",
    "RPE 8 · supino, 3 s de bajada": "RPE 8 · supinated, 3 s lowering",
    "Continuo": "Continuous",
    "Test 3RM opcional (RPE 9) y series al 80 % a máxima velocidad":
        "Optional 3RM test (RPE 9), then sets at 80% at max speed",
    "Test 3RM opcional (RPE 9) y series al 75 % a máxima velocidad":
        "Optional 3RM test (RPE 9), then sets at 75% at max speed",
}

REST = {
    "—": "",
    "30 s (superserie 4a + 4b)": "30 s (superset 4a + 4b)",
    "30 s": "30 s",
    "2 min": "2 min",
    "30 s → salto · 2–3 min entre rondas": "30 s → jump · 2–3 min between rounds",
    "30 s → salto · 2 min entre rondas": "30 s → jump · 2 min between rounds",
    "30 s tras cada serie de sentadilla": "30 s after each squat set",
    "90 s–2 min": "90 s–2 min",
    "60–90 s": "60–90 s",
    "30–60 s tras el RDL": "30–60 s after the RDL",
    "30–60 s": "30–60 s",
    "60 s": "60 s",
    "60–90 s entre series": "60–90 s between sets",
    "30 s tras el peso muerto · 10–15 s entre drop jumps": "30 s after the deadlift · 10–15 s between drop jumps",
    "90 s": "90 s",
    "30 s tras la sentadilla": "30 s after the squat",
    "30 s tras cada serie de banca": "30 s after each bench set",
    "30 s tras la zancada": "30 s after the lunge",
}

NOTES = {
    "Si cuesta más de lo normal es día ámbar o rojo (ver Resumen)":
        "If this feels harder than usual it's an amber or red day (see Rules)",
    "En fresco, antes de la fuerza. Si la barra se frena o fallas la recepción, baja la carga":
        "Fresh, before strength work. If the bar slows or you miss the catch, drop the load",
    "% sobre tu sentadilla trasera (≈70–78 % de tu frontal); manda el RPE":
        "% of your back squat (≈70–78% of your front squat); RPE rules",
    "Baja del cajón andando": "Step down from the box",
    "Objetivo de Charles: +50 % del peso corporal ×5": "Charles' target: +50% bodyweight ×5",
    "Bisagra accesoria el día de sentadilla (Charles)": "Accessory hinge on squat day (Charles)",
    "Isométricos al inicio de la semana (Charles)": "Isometrics early in the week (Charles)",
    "Para la serie si cae la técnica": "Stop the set when technique drops",
    "% sobre tu peso muerto convencional; manda el RPE": "% of your conventional deadlift; RPE rules",
    "Objetivo: 40–50 % del peso corporal en cada mano": "Target: 40–50% bodyweight in each hand",
    "Recepción en front rack; si te falla la muñeca, ayúdate con straps (Charles)":
        "Catch in the front rack; use straps if your wrist limits you (Charles)",
    "Flexo-extensión al final de la semana (Charles)": "Flexion/extension late in the week (Charles)",
    "Al final: exige mucho agarre (Charles)": "Last: very grip-demanding (Charles)",
    "% sobre tu sentadilla trasera; manda el RPE": "% of your back squat; RPE rules",
    "Pausa de 2 s en el pecho": "2 s pause on the chest",
    "Pausa de 2 s abajo": "2 s pause at the bottom",
    "30 s → split jumps": "30 s → split jumps",
    "% sobre tu cargada colgada; Recepción en front rack; si te falla la muñeca, ayúdate con straps (Charles)":
        "% of your hang clean; catch in the front rack; use straps if your wrist limits you (Charles)",
    "Balístico al 25–30 % del 1RM (estudio 17)": "Ballistic at 25–30% of 1RM (study 17)",
    "Si no testeas: 4×2 al 87,5 %": "If you don't test: 4×2 at 87.5%",
    "Si no testeas: 4×2 al 85 %": "If you don't test: 4×2 at 85%",
}

REF = {
    "Sentadilla trasera": "squat",
    "Peso muerto": "deadlift",
    "Press banca": "bench",
    "Arrancada de potencia colgada": "hangSnatch",
    "Cargada de potencia colgada": "hangClean",
}

VIDEO_SOURCE = {
    "Vídeo largo de Charles": "long",
    "Biblioteca de Charles": "library",
    "Sin vídeo (estudio 17)": "none",
}

JUMP_BLOCKS = {"Light plyometrics", "Plyometric block", "Contrast jump"}


def reps_en(s):
    s = str(s)
    s = s.replace("2 recorridos (subir y bajar)", "2 trips (up and down)")
    s = s.replace(" cada posición", " each position").replace(" por movimiento", " per movement")
    s = s.replace(" por dirección", " per direction")
    s = s.replace("/lado", "/side").replace("/pierna", "/leg").replace("/mano", "/hand")
    return s


def contacts_per_set(reps):
    """Lower-body ground contacts in one set, e.g. '10' -> 10, '6/side' -> 12."""
    m = re.match(r"^(\d+)(?:–(\d+))?(/side|/leg)?$", reps)
    if not m:
        return 0
    n = int(m.group(1))
    return n * 2 if m.group(3) else n


def intensity_en(s):
    if s in INTENSITY:
        return INTENSITY[s]
    if re.fullmatch(r"RPE [\d–,]+", s):  # plain "RPE 8–8,5"
        return s.replace(",", ".")
    raise SystemExit(f"Missing intensity translation: {s!r}")


def need(d, key, what):
    if key not in d:
        raise SystemExit(f"Missing {what} translation: {key!r}")
    return d[key]


wb = openpyxl.load_workbook(XLSX, data_only=True)
ws = wb["Programa"]
rows = []
for r in ws.iter_rows(min_row=2):
    if r[0].value is None:
        continue
    week, meso, day, order, block, name = (c.value for c in r[:6])
    sets, reps, intensity, pct, ref, load, rest, notes = (c.value for c in r[6:14])
    block_en = need(BLOCK, block, "block")
    reps_s = reps_en(reps)
    row = {
        "key": f"w{week}-{day}-{order}",
        "week": int(week),
        "day": day,
        "order": str(order),
        "block": block_en,
        "name": EXERCISE.get(name, name),
        "sets": sum(int(x) for x in str(sets).split("+")),
        "setsLabel": str(sets).replace(" ", ""),
        "reps": reps_s,
        "intensity": intensity_en(intensity),
        "pct": float(pct) if pct is not None else None,
        "ref": REF[ref] if ref else None,
        "rest": need(REST, rest, "rest"),
        "notes": need(NOTES, notes, "notes") if notes else "",
        "video": r[14].hyperlink.target if r[14].hyperlink else None,
        "videoSource": VIDEO_SOURCE.get(r[15].value, "library"),
        "contactsPerSet": contacts_per_set(reps_s) if block_en in JUMP_BLOCKS else 0,
    }
    rows.append(row)

# Weekly targets from the "Mesociclos" sheet (contacts, drop height, conditioning focus)
weeks = []
DROP = {"Sin caídas": "No drops"}
for r in wb["Mesociclos"].iter_rows(min_row=4, values_only=True):
    if not isinstance(r[0], int):
        continue
    weeks.append({
        "week": r[0],
        "meso": MESO[r[1]],
        "contacts": {"A": r[10], "B": r[11], "C": r[12], "total": r[13]},
        "dropHeight": DROP.get(r[14], r[14]),
    })

json.dump({"weeks": weeks, "exercises": rows}, open(OUT, "w"), ensure_ascii=False, indent=1)
print(len(rows), "exercises,", len(weeks), "weeks ->", OUT)
