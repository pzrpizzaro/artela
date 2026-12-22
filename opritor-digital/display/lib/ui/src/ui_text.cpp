#include "ui_text.h"

namespace ui {

namespace {
struct Entry {
  T id;
  const char* ro;
  const char* en;
};

// Ordinea trebuie sa urmeze enum-ul T (verificat la pornire de lookup()).
const Entry kText[] = {
    {T_NAV_EXEC, "Debitare", "Cutting"},
    {T_NAV_MANUAL, "Manual", "Manual"},
    {T_NAV_PROJECTS, "Proiecte", "Projects"},
    {T_NAV_SETTINGS, "Setări", "Settings"},
    {T_STOP, "STOP", "STOP"},
    {T_LINK_OFFLINE, "Fără legătură", "No link"},
    {T_LINK_CONNECTING, "Conectare…", "Connecting…"},
    {T_LINK_AUTH, "Token greșit", "Wrong token"},
    {T_LINK_LOST, "Legătură pierdută", "Link lost"},
    {T_ST_BOOT, "Pornire", "Starting"},
    {T_ST_NEEDS_HOMING, "Nereferențiat", "Not homed"},
    {T_ST_HOMING, "Referențiere…", "Homing…"},
    {T_ST_IDLE, "Pregătit", "Ready"},
    {T_ST_MOVING, "În mișcare", "Moving"},
    {T_ST_JOGGING, "Deplasare", "Jogging"},
    {T_ST_ESTOP, "E-STOP", "E-STOP"},
    {T_ST_FAULT, "Defect", "Fault"},

    {T_PART_N, "PIESA %d/%d", "PART %d/%d"},
    {T_PCS, "buc", "pcs"},
    {T_TARGET, "COTĂ", "TARGET"},
    {T_LIVE, "POZIȚIE ACTUALĂ", "CURRENT POSITION"},
    {T_FINAL_CUT, "Final %s → debitare %s mm", "Final %s → cut %s mm"},
    {T_MOVE_TO, "MUTĂ → %s", "MOVE → %s"},
    {T_PARTS_LIST, "Lista pieselor", "Parts list"},
    {T_PH_READY, "Apăsați MUTĂ pentru a poziționa opritorul la %s mm.", "Tap MOVE to position the stop at %s mm."},
    {T_PH_SENDING, "Se trimite comanda…", "Sending…"},
    {T_PH_CONFIRM, "Apăsați CONFIRM pe opritor", "Press CONFIRM on the stop"},
    {T_PH_CONFIRM_SUB, "Mișcarea pornește doar după confirmare. Mâinile departe!",
     "Motion starts only after confirmation. Hands clear!"},
    {T_PH_MOVING, "În mișcare → %s mm", "Moving → %s mm"},
    {T_PH_MOVING_SUB, "Nu atingeți opritorul până la oprire.", "Do not touch the stop until it halts."},
    {T_PH_ARRIVED, "Ajuns la %s mm — tăiați piesa", "At %s mm — make the cut"},
    {T_PH_ARRIVED_SUB, "Mai sunt %d buc din această piesă.", "%d pcs of this part left."},
    {T_PH_ARRIVED_LAST, "Ultima bucată din această piesă.", "Last piece of this part."},
    {T_PH_ERROR, "Mișcare refuzată: %s", "Move refused: %s"},
    {T_CONFIRM, "CONFIRMĂ", "CONFIRM"},
    {T_CANCEL, "Anulează", "Cancel"},
    {T_CUT_DONE, "Tăiat (%d/%d)", "Cut done (%d/%d)"},
    {T_BACK, "Înapoi", "Back"},
    {T_SKIP, "Sari peste", "Skip"},
    {T_NEXT, "Următoarea", "Next"},
    {T_NO_PROJECT, "Niciun proiect în lucru", "No project running"},
    {T_NO_PROJECT_SUB, "Alegeți sau creați un proiect, apoi apăsați „Începe debitarea”.",
     "Pick or create a project, then tap “Start cutting”."},
    {T_GO_PROJECTS, "Proiecte", "Projects"},
    {T_COMPLETE, "Proiect terminat!", "Project complete!"},
    {T_COMPLETE_SUB, "%d buc debitate · %s m în această sesiune", "%d pcs cut · %s m this session"},
    {T_BL_NOLINK, "Fără legătură cu opritorul.", "No link to the stop."},
    {T_BL_NOTHOMED, "Faceți întâi referențierea (Manual → Referențiere).", "Home the stop first (Manual → Home)."},
    {T_BL_BUSY, "Opritorul este ocupat.", "The stop is busy."},
    {T_BL_ESTOP, "E-STOP activ: eliberați butonul, apoi resetați.", "E-STOP active: release it, then reset."},
    {T_BL_FAULT, "Defect: %s", "Fault: %s"},
    {T_BL_RANGE, "Cota e în afara cursei (%s–%s mm).", "Outside the travel (%s–%s mm)."},
    {T_LINK_LOST_NOTICE, "Mutarea a fost anulată. Verificați cablul, apoi apăsați din nou MUTĂ.",
     "The move was cancelled. Check the cable, then tap MOVE again."},
    {T_ESTOP_RESET, "Reset", "Reset"},
    {T_ERR_PREFIX, "Eroare", "Error"},

    {T_POSITION, "POZIȚIE OPRITOR", "STOP POSITION"},
    {T_HOMED, "Referențiat", "Homed"},
    {T_NOT_HOMED, "Nereferențiat", "Not homed"},
    {T_GOTO, "Mergi la cotă", "Go to position"},
    {T_HOME, "Referențiere", "Home"},
    {T_JOG_TITLE, "Deplasare manuală", "Manual jog"},
    {T_JOG_HINT, "Țineți apăsat pentru mișcare continuă.",
     "Hold for continuous motion."},
    {T_HOLD, "Ține", "Hold"},
    {T_MANUAL_HINT, "Sensul + îndepărtează opritorul de pânză. MUTĂ cere CONFIRM pe opritor.",
     "Direction + moves away from the blade. MOVE needs CONFIRM on the stop."},
    {T_MANUAL_CONFIRM, "Apăsați CONFIRM pe opritor (→ %s mm)", "Press CONFIRM on the stop (→ %s mm)"},
    {T_KP_GOTO_TITLE, "Mergi la cotă", "Go to position"},
    {T_KP_RANGE, "Cursă %s – %s mm", "Travel %s – %s mm"},
    {T_KP_MOVE, "MUTĂ", "MOVE"},
    {T_OK, "OK", "OK"},
    {T_KP_INVALID, "Valoare invalidă", "Invalid value"},

    {T_PROJECTS, "Proiecte", "Projects"},
    {T_NEW_PROJECT, "Proiect nou", "New project"},
    {T_NO_PROJECTS, "Niciun proiect. Apăsați „Proiect nou”.", "No projects. Tap “New project”."},
    {T_PROJECT_SUB, "%d piese · %d/%d buc", "%d parts · %d/%d pcs"},
    {T_NO_PARTS, "Nicio piesă. Apăsați „Piesă”.", "No parts. Tap “Part”."},
    {T_ADD_PART, "Piesă", "Part"},
    {T_START_CUT, "Începe debitarea", "Start cutting"},
    {T_RESUME_CUT, "Continuă debitarea", "Resume cutting"},
    {T_BLADE, "Pânză (kerf)", "Blade (kerf)"},
    {T_KERF_TITLE, "Lățimea tăieturii (kerf)", "Blade kerf"},
    {T_DIM, "Cote", "Sizes"},
    {T_DIM_FINAL, "finale", "final"},
    {T_DIM_CUT, "de debitare", "cut size"},
    {T_ORDER, "Ordine", "Order"},
    {T_ORD_L2S, "lung → scurt", "long → short"},
    {T_ORD_S2L, "scurt → lung", "short → long"},
    {T_ORD_MIN, "drum minim", "min. travel"},
    {T_ORD_ENTERED, "ca introduse", "as entered"},
    {T_PROJECT_NAME, "Numele proiectului", "Project name"},
    {T_DELETE_PROJECT_Q, "Ștergeți proiectul „%s”?", "Delete project “%s”?"},
    {T_DELETE, "Șterge", "Delete"},
    {T_RENAME, "Redenumește", "Rename"},
    {T_PART_NEW, "Piesă nouă", "New part"},
    {T_PART_EDIT, "Editare piesă", "Edit part"},
    {T_NAME, "Nume", "Name"},
    {T_FINAL_LEN, "Lungime finală", "Final length"},
    {T_CUT_LEN, "Lungime debitată", "Cut length"},
    {T_QTY, "Bucăți", "Quantity"},
    {T_BAND_A, "Cant capăt A", "Edge band A"},
    {T_BAND_B, "Cant capăt B", "Edge band B"},
    {T_SAVE, "Salvează", "Save"},
    {T_STOP_AT, "cotă %s mm", "stop at %s mm"},
    {T_DELETE_PART_Q, "Ștergeți piesa „%s”?", "Delete part “%s”?"},
    {T_PART_NAME_DEFAULT, "Piesa %d", "Part %d"},
    {T_NONE, "fără", "none"},

    {T_SETTINGS, "Setări", "Settings"},
    {T_LINK, "Legătura RS485", "RS485 link"},
    {T_STATE, "Stare", "State"},
    {T_TOKEN, "Token", "Token"},
    {T_TOKEN_NOT_SET, "nesetat", "not set"},
    {T_CHANGE, "Schimbă", "Change"},
    {T_FIRMWARE, "Controler", "Controller"},
    {T_SUPPLY, "Alimentare", "Supply"},
    {T_TEMP, "Temperatură", "Temperature"},
    {T_LINES, "Linii primite / trimise", "Lines in / out"},
    {T_RETRIES, "Retrimiteri / expirate", "Retries / timeouts"},
    {T_LOSSES, "Pierderi legătură", "Link losses"},
    {T_LANGUAGE, "Limbă", "Language"},
    {T_BRIGHTNESS, "Luminozitate", "Brightness"},
    {T_SAFETY_LOG, "Jurnal de siguranță", "Safety log"},
    {T_SAFETY_LOG_EMPTY, "Jurnalul este gol.", "The log is empty."},
    {T_LOADING, "Se încarcă…", "Loading…"},
    {T_ABOUT, "Despre", "About"},
    {T_ABOUT_TEXT, "Opritor Digital · afișaj %s · protocol v1.1\nAfișajul nu are rol de siguranță: oprirea de urgență și CONFIRM sunt pe opritor.",
     "Opritor Digital · display %s · protocol v1.1\nThe display has no safety role: emergency stop and CONFIRM are on the stop unit."},
    {T_TOKEN_TITLE, "Token = parola dispozitivului (eticheta opritorului)", "Token = device password (label on the stop)"},
    {T_CLOSE, "Închide", "Close"},
    {T_RANGE_INFO, "Cursă", "Travel"},
    {T_SESSION, "Sesiune", "Session"},
};
static_assert(sizeof(kText) / sizeof(kText[0]) == T__COUNT, "kText incomplet");

Lang gLang = Lang::RO;
}  // namespace

void setLang(Lang l) { gLang = l; }
Lang lang() { return gLang; }
bool ro() { return gLang == Lang::RO; }

const char* tr(T id) {
  if (id < 0 || id >= T__COUNT) return "?";
  const Entry& e = kText[id];
  if (e.id != id) return "?";  // ordine gresita (prins de testul de traduceri din simulator)
  return gLang == Lang::RO ? e.ro : e.en;
}

}  // namespace ui
