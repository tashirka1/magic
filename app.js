(() => {
  "use strict";

  const root = document.documentElement;
  const header = document.getElementById("site-header");
  const dialog = document.getElementById("test-dialog");
  const stage = document.getElementById("test-stage");
  const loadingTemplate = document.getElementById("dialog-loading-template");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let lastOpener = null;

  /* ------------------------------------------------------------------------
     Header
     ------------------------------------------------------------------------ */

  const updateHeader = () => {
    if (!header) return;
    header.classList.toggle("is-scrolled", window.scrollY > 16);
  };

  updateHeader();
  window.addEventListener("scroll", updateHeader, { passive: true });

  /* ------------------------------------------------------------------------
     Gentle reveal for content below the first screen
     ------------------------------------------------------------------------ */

  if (!reduceMotion && "IntersectionObserver" in window) {
    const items = Array.from(document.querySelectorAll("[data-reveal]"));
    const fold = (window.innerHeight || root.clientHeight) * 0.9;

    const hidden = items.filter((item) => item.getBoundingClientRect().top > fold);
    hidden.forEach((item) => item.classList.add("will-reveal"));

    const observer = new IntersectionObserver(
      (entries, instance) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          instance.unobserve(entry.target);
        });
      },
      { rootMargin: "0px 0px -7% 0px", threshold: 0.04 }
    );

    hidden.forEach((item) => observer.observe(item));
  }

  /* ------------------------------------------------------------------------
     Dialog
     ------------------------------------------------------------------------ */

  const setLoading = () => {
    if (!stage || !loadingTemplate) return;
    stage.replaceChildren(loadingTemplate.content.cloneNode(true));
  };

  const openDialog = (opener) => {
    if (!dialog || !stage) return;
    lastOpener = opener instanceof HTMLElement ? opener : null;
    setLoading();
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
    root.classList.add("modal-open");
  };

  const closeDialog = () => {
    if (!dialog || !dialog.open) return;
    root.classList.remove("modal-open");
    if (typeof dialog.close === "function") {
      dialog.close();
    } else {
      dialog.removeAttribute("open");
    }
  };

  const scrollTo = (selector) => {
    const target = selector ? document.querySelector(selector) : null;
    if (!target) return;
    target.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    });
  };

  // Capture phase: the dialog opens (and shows its loading state) before htmx
  // starts the request, so the loading placeholder can never overwrite content.
  document.addEventListener(
    "click",
    (event) => {
      const opener = event.target instanceof Element
        ? event.target.closest("[data-open-dialog]")
        : null;

      if (!opener) return;
      if (opener.hasAttribute("disabled")) return;
      openDialog(opener);
    },
    true
  );

  document.addEventListener("click", (event) => {
    const closer = event.target instanceof Element
      ? event.target.closest("[data-close-dialog]")
      : null;

    if (!closer || !dialog || !dialog.open) return;

    const destination = closer.dataset.scroll || "";
    closeDialog();
    if (destination) {
      window.requestAnimationFrame(() => scrollTo(destination));
    }
  });

  if (dialog) {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) closeDialog();
    });

    // Esc closes a native dialog before the "close" event is dispatched.
    dialog.addEventListener("cancel", () => {
      root.classList.remove("modal-open");
    });

    dialog.addEventListener("close", () => {
      root.classList.remove("modal-open");
      if (lastOpener && document.contains(lastOpener)) {
        lastOpener.focus({ preventScroll: true });
      }
    });
  }

  /* ------------------------------------------------------------------------
     htmx: focus, scroll reset, loading + errors
     ------------------------------------------------------------------------ */

  document.addEventListener("htmx:beforeRequest", (event) => {
    const requestTarget = event.detail && event.detail.target;
    if (requestTarget === stage) stage.setAttribute("aria-busy", "true");
  });

  document.addEventListener("htmx:afterSwap", (event) => {
    if (!stage || !event.detail || event.detail.target !== stage) return;

    stage.removeAttribute("aria-busy");
    stage.scrollTop = 0;

    const title = stage.querySelector("#dialog-title");
    if (title && dialog && dialog.open) {
      title.setAttribute("tabindex", "-1");
      window.requestAnimationFrame(() => title.focus({ preventScroll: true }));
    }
  });

  document.addEventListener("htmx:afterRequest", (event) => {
    const requestTarget = event.detail && event.detail.target;
    if (requestTarget === stage) stage.removeAttribute("aria-busy");
  });

  const showStageError = () => {
    if (!stage || !dialog || !dialog.open) return;

    stage.removeAttribute("aria-busy");
    stage.innerHTML = `
      <div class="stage-error">
        <h2 id="dialog-title" tabindex="-1">Не удалось открыть практику</h2>
        <p>Проверьте соединение и попробуйте ещё раз. Если сайт открыт двойным кликом по файлу, запустите локальный сервер — инструкция есть в README.</p>
        <button class="btn btn--ghost" type="button" data-close-dialog>Закрыть</button>
      </div>
    `;
    stage.scrollTop = 0;
  };

  ["htmx:responseError", "htmx:sendError", "htmx:timeout", "htmx:swapError", "htmx:targetError"].forEach((name) => {
    document.addEventListener(name, () => {
      if (dialog && dialog.open) showStageError();
    });
  });

  /* ------------------------------------------------------------------------
     Test score: all data stays in this browser tab
     ------------------------------------------------------------------------ */

  const updateProgress = (form) => {
    const questions = Array.from(form.querySelectorAll(".question"));
    const answered = questions.filter((question) => question.querySelector('input[type="radio"]:checked')).length;
    const bar = form.querySelector(".quiz__bar");
    const count = form.querySelector(".quiz__count");

    if (bar) bar.style.transform = `scaleX(${answered / questions.length})`;
    if (count) count.textContent = `${answered} из ${questions.length}`;
  };

  document.addEventListener("change", (event) => {
    const form = event.target instanceof Element
      ? event.target.closest(".quiz__form")
      : null;
    if (form) updateProgress(form);
  });

  const loadStage = (url) => {
    if (!stage || !window.htmx) {
      showStageError();
      return;
    }

    stage.setAttribute("aria-busy", "true");
    window.htmx.ajax("GET", url, {
      target: "#test-stage",
      swap: "innerHTML",
    });
  };

  document.addEventListener("submit", (event) => {
    const form = event.target instanceof Element
      ? event.target.closest(".quiz__form")
      : null;

    if (!form) return;
    event.preventDefault();

    if (!form.reportValidity()) return;

    const checked = Array.from(form.querySelectorAll('input[type="radio"]:checked'));
    const total = form.querySelectorAll(".question").length;

    if (checked.length < total) {
      form.reportValidity();
      return;
    }

    const score = checked.reduce((sum, input) => sum + Number.parseInt(input.value, 10), 0);
    const lowMax = Number.parseInt(form.dataset.lowMax || "3", 10);
    const midMax = Number.parseInt(form.dataset.midMax || "7", 10);
    const test = form.dataset.test;

    if (!test) return;

    let level = "high";
    if (score <= lowMax) level = "low";
    else if (score <= midMax) level = "medium";

    const submit = form.querySelector('button[type="submit"]');
    if (submit) submit.disabled = true;

    loadStage(`fragments/results/${test}-${level}.html`);
  });
})();
