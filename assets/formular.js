/* ============================================================
   formular.js — Versand der Kontaktformulare
   Liegt auf peterschun.com unter /assets/formular.js

   Gilt fuer jedes Formular mit dem Merkmal data-formular.

   Ablauf:
   1. Pflichtfelder pruefen. Fehlt etwas, bleibt die Seite stehen
      und das erste fehlende Feld bekommt den Fokus.
   2. Versand per fetch an die action-URL des Formulars, das ist
      seit 24.12.2026 /kontakt/senden.php. Das Skript traegt die
      Anfrage in Brevo ein, schickt eine Mail an Dennis und
      antwortet wie bisher Brevo:
         {"success":true}
         {"success":false,"errors":{"FELD":"..."}}
      Fuer den Spamschutz holt sich das Formular beim ersten
      Tippen eine Zeitmarke vom Server und schickt sie mit.
   3. Nur bei success=true geht es weiter auf /danke/. Der
      Brief-Code wird mitgenommen. Ein Formular kann mit
      data-danke="/verein/danke/" eine eigene Dankeseite angeben.
      Mit data-fertig="gesendet" bleibt der Besucher auf der Seite:
      Das Formular verschwindet und das Element mit dieser id
      erscheint.
   4. Bei Ablehnung, Netzfehler oder Zeitueberschreitung erscheint
      der Hinweis mit Telefonnummer und E-Mail, der Knopf wird
      wieder frei, und der Grund steht in der Browser-Konsole.

   WICHTIG — BETRIEBS_ID
   Im Brevo-Formular ist BETRIEBS_ID ein Pflichtfeld. Ist es leer,
   verwirft Brevo die komplette Anfrage. Jedes Formular hat deshalb
   ein verstecktes Feld mit dem Vorgabewert "ohne-code"; liegt ein
   Brief-Code vor, ueberschreibt ihn /assets/kampagne.js.
   ============================================================ */
(function () {
  "use strict";

  var DANKE    = "/danke/";
  var WARTEN   = 20000;          /* 20 Sekunden bis zum Abbruch */
  var MARKE_MIN = 3500;          /* etwas mehr als MIN_SEKUNDEN in senden.php */
  var MAIL     = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var SPEICHER = "peterschun_kampagne";

  /* ---------- Brief-Code fuer die Dankeseite ---------- */

  function briefCode() {
    try {
      var ausAdresse = new URLSearchParams(window.location.search).get("bid");
      if (ausAdresse) return ausAdresse;

      var roh = window.sessionStorage.getItem(SPEICHER);
      if (roh) {
        var daten = JSON.parse(roh);
        if (daten && daten.bid) return daten.bid;
      }
    } catch (e) {
      /* Privates Fenster oder Speicher aus: dann ohne Code. */
    }
    return "";
  }

  function zurDankeseite(eigene) {
    var ziel = eigene || DANKE;
    var code = briefCode();
    if (code) ziel += (ziel.indexOf("?") > -1 ? "&" : "?") + "bid=" + encodeURIComponent(code);
    window.location.assign(ziel);
  }

  /* ---------- Pflichtfelder ---------- */

  function pruefen(form) {
    var fehlend = [];
    var felder = form.querySelectorAll("input[required], textarea[required], select[required]");

    Array.prototype.forEach.call(felder, function (el) {
      var leer = el.type === "checkbox" ? !el.checked : !el.value.trim();
      var mailFalsch = el.type === "email" && el.value.trim() && !MAIL.test(el.value.trim());

      if (leer || mailFalsch) {
        fehlend.push(el);
        el.setAttribute("aria-invalid", "true");
      } else {
        el.removeAttribute("aria-invalid");
      }
    });

    return fehlend;
  }

  /* ---------- Zeitmarke fuer den Spamschutz ---------- */

  function markeHolen(adresse) {
    var geholt = Date.now();
    return window.fetch(adresse + "?marke=1", { headers: { "Accept": "application/json" }, cache: "no-store" })
      .then(function (antwort) { return antwort.json(); })
      .then(function (daten) { return { wert: String(daten.marke || ""), geholt: geholt }; });
  }

  /* Wartet, bis die Marke alt genug ist. Das merkt nur, wer in
     unter vier Sekunden fertig ist. */
  function reifen(marke) {
    var rest = MARKE_MIN - (Date.now() - marke.geholt);
    if (rest <= 0) return Promise.resolve(marke);
    return new Promise(function (weiter) {
      window.setTimeout(function () { weiter(marke); }, rest);
    });
  }

  /* ---------- Ein Formular einrichten ---------- */

  function einrichten(form) {
    var hinweis = form.querySelector(".form-error");
    var panne   = form.querySelector(".form-fail");
    var knopf   = form.querySelector('button[type="submit"]');

    var knopfText = knopf ? knopf.textContent : "";
    var laeuft = false;
    var marke = null;            /* Versprechen auf die Zeitmarke */

    function markeBereit() {
      if (!marke) {
        marke = markeHolen(form.action);
        marke.catch(function () { marke = null; });
      }
      return marke;
    }

    function anzeigen(el) { if (el) el.classList.add("on"); }
    function verbergen(el) { if (el) el.classList.remove("on"); }

    function freigeben() {
      laeuft = false;
      if (knopf) {
        knopf.disabled = false;
        knopf.textContent = knopfText;
      }
    }

    function scheitern(grund) {
      freigeben();
      anzeigen(panne);
      if (panne) panne.scrollIntoView({ block: "center", behavior: "smooth" });
      if (window.console) window.console.warn("[Formular] Versand nicht erfolgreich:", grund);
    }

    function geschafft() {
      var fertig = document.getElementById(form.getAttribute("data-fertig") || "");
      if (!fertig) {
        zurDankeseite(form.getAttribute("data-danke"));
        return;
      }
      freigeben();
      form.reset();
      form.hidden = true;
      fertig.hidden = false;
      fertig.focus();
      document.dispatchEvent(new CustomEvent("anfrage-gesendet"));
    }

    form.addEventListener("focusin", markeBereit);

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (laeuft) return;

      var fehlend = pruefen(form);
      if (fehlend.length) {
        anzeigen(hinweis);
        fehlend[0].focus();
        return;
      }
      verbergen(hinweis);
      verbergen(panne);

      laeuft = true;
      if (knopf) {
        knopf.disabled = true;
        knopf.textContent = "Wird gesendet";
      }

      /* Abbruch, falls der Server nicht rechtzeitig antwortet. */
      var abbruch = null;
      var uhr = null;
      if (typeof AbortController === "function") {
        abbruch = new AbortController();
        uhr = window.setTimeout(function () { abbruch.abort(); }, WARTEN);
      }

      function senden(versuch) {
        return markeBereit().then(reifen).then(function (m) {
          var daten = new FormData(form);
          daten.set("marke", m.wert);
          var auftrag = {
            method: "POST",
            body: new URLSearchParams(daten),
            headers: { "Accept": "application/json" }
          };
          if (abbruch) auftrag.signal = abbruch.signal;
          return window.fetch(form.action, auftrag);
        }).then(function (antwort) {
          return antwort.text().then(function (text) {
            var daten = null;
            try { daten = JSON.parse(text); } catch (e) { /* kein JSON */ }

            /* Marke abgelaufen, weil die Seite lange offen war: einmal neu holen. */
            if (versuch === 1 && daten && daten.errors && daten.errors.marke) {
              marke = null;
              return senden(2);
            }
            return { ok: antwort.ok, status: antwort.status, text: text, daten: daten };
          });
        });
      }

      senden(1)
        .then(function (a) {
          if (uhr) window.clearTimeout(uhr);
          marke = null;
          if (a.ok && a.daten && a.daten.success === true) {
            geschafft();
            return;
          }
          scheitern("HTTP " + a.status + ": " + a.text.slice(0, 300));
        })
        .catch(function (fehler) {
          if (uhr) window.clearTimeout(uhr);
          marke = null;
          scheitern(String(fehler));
        });
    });

    form.addEventListener("input", function (e) {
      if (e.target.hasAttribute("aria-invalid")) pruefen(form);
    });

    form.addEventListener("change", function (e) {
      if (e.target.type === "checkbox" && e.target.hasAttribute("aria-invalid")) pruefen(form);
    });
  }

  function los() {
    Array.prototype.forEach.call(
      document.querySelectorAll("form[data-formular]"),
      einrichten
    );
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", los);
  } else {
    los();
  }
})();
