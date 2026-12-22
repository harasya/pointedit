(() => {
  const demo = document.getElementById("demo");
  if (demo) {
    const target = document.getElementById("demo-target");
    const promptEl = document.getElementById("demo-prompt");
    const status = document.getElementById("demo-status");
    const approve = document.getElementById("demo-approve");
    const reject = document.getElementById("demo-reject");
    const reset = document.getElementById("demo-reset");
    const actions = document.getElementById("demo-actions");
    const explainBox = document.getElementById("demo-explain");
    const chips = [...demo.querySelectorAll(".chip")];
    const modeBtns = [...demo.querySelectorAll(".mode-btn")];
    const diffs = [...demo.querySelectorAll(".diff")];
    const originalStatus = status.textContent;

    const copyBySection = {
      hero: {
        editPrompt: "Make the headline shorter and tighten the padding.",
        explainPrompt: "Why is this hero headline wrapping onto three lines?",
        explainText:
          "The <h1> in src/routes/index.tsx has 8 words without a max-width constraint, so it wraps on medium viewports."
      },
      pricing: {
        editPrompt: "Tighten card padding so three tiers fit on laptop screens.",
        explainPrompt: "Where is the pricing card spacing defined?",
        explainText:
          "Padding is set to 32px 28px in src/components/PricingCard.css inside .pricing-card."
      },
      footer: {
        editPrompt: "Replace the generic copyright line with a Pointedit note.",
        explainPrompt: "Which component renders the footer copyright?",
        explainText:
          "src/components/Footer.tsx renders the bottom <p> inside <footer>."
      }
    };

    let current = "hero";
    let mode = "edit";
    let state = "pending";

    const render = () => {
      const activeChip = chips.find((c) => c.dataset.section === current) || chips[0];
      chips.forEach((c) => c.classList.toggle("is-on", c === activeChip));
      modeBtns.forEach((b) => b.classList.toggle("is-on", b.dataset.mode === mode));
      target.textContent = activeChip.dataset.selector;

      const info = copyBySection[current] || copyBySection.hero;
      const isExplain = mode === "explain";
      promptEl.textContent = isExplain ? info.explainPrompt : info.editPrompt;

      diffs.forEach((d) => {
        d.hidden = isExplain || d.id !== activeChip.dataset.diff;
      });
      explainBox.hidden = !isExplain;
      explainBox.textContent = isExplain ? info.explainText : "";
      actions.hidden = isExplain;

      if (isExplain) {
        status.textContent = "Explain mode returns plain text only. No files touched.";
      } else if (state === "approved") {
        status.textContent = `Approved ${target.textContent}. File written, backup kept.`;
      } else if (state === "rejected") {
        status.textContent = `Rejected ${target.textContent}. Source untouched.`;
      } else {
        status.textContent = originalStatus;
      }

      approve.textContent = state === "approved" ? "Approved" : "Approve";
      reject.textContent = state === "rejected" ? "Rejected" : "Reject";
      approve.disabled = state !== "pending";
      reject.disabled = state !== "pending";
      reset.hidden = state === "pending";
    };

    chips.forEach((chip) =>
      chip.addEventListener("click", () => {
        current = chip.dataset.section;
        state = "pending";
        render();
      })
    );

    modeBtns.forEach((btn) =>
      btn.addEventListener("click", () => {
        mode = btn.dataset.mode;
        state = "pending";
        render();
      })
    );

    approve.addEventListener("click", () => {
      if (state !== "pending" || mode !== "edit") return;
      state = "approved";
      render();
    });

    reject.addEventListener("click", () => {
      if (state !== "pending" || mode !== "edit") return;
      state = "rejected";
      render();
    });

    reset.addEventListener("click", () => {
      state = "pending";
      render();
    });

    render();
  }

  const howSteps = document.getElementById("how-steps");
  const howStage = document.getElementById("how-stage");
  if (howSteps && howStage) {
    const triggers = [...howSteps.querySelectorAll(".step-trigger")];
    const panes = [...howStage.querySelectorAll(".how-pane")];
    const titleEl = document.getElementById("how-stage-title");
    const counterEl = document.getElementById("how-counter");
    const prevBtn = document.getElementById("how-prev");
    const nextBtn = document.getElementById("how-next");
    const titles = {
      1: "Browser — localhost:3000",
      2: "Extension — Chatroom",
      3: "Bridge — 127.0.0.1:47611",
      4: "IDE — Pointedit panel"
    };
    let activeStep = 1;

    const setStep = (step) => {
      activeStep = ((step - 1 + triggers.length) % triggers.length) + 1;
      triggers.forEach((btn) => {
        const on = Number(btn.dataset.howStep) === activeStep;
        btn.classList.toggle("is-on", on);
        if (on) btn.setAttribute("aria-current", "step");
        else btn.removeAttribute("aria-current");
      });
      panes.forEach((pane) => {
        pane.hidden = Number(pane.dataset.howPane) !== activeStep;
      });
      titleEl.textContent = titles[activeStep];
      counterEl.textContent = `0${activeStep} / 0${triggers.length}`;
    };

    triggers.forEach((btn) =>
      btn.addEventListener("click", () => setStep(Number(btn.dataset.howStep)))
    );
    prevBtn.addEventListener("click", () => setStep(activeStep - 1));
    nextBtn.addEventListener("click", () => setStep(activeStep + 1));
    setStep(1);
  }

  const revealEls = [...document.querySelectorAll(".reveal")];
  if (!("IntersectionObserver" in window) || revealEls.length === 0) {
    return;
  }

  const belowFold = revealEls.filter(
    (el) => el.getBoundingClientRect().top > window.innerHeight * 0.92
  );
  if (belowFold.length === 0) {
    return;
  }

  belowFold.forEach((el) => el.classList.add("will-reveal"));

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const siblings = [...entry.target.parentElement.children].filter((el) =>
          el.classList.contains("will-reveal")
        );
        const index = Math.max(0, siblings.indexOf(entry.target));
        entry.target.style.transitionDelay = `${Math.min(index, 5) * 55}ms`;
        entry.target.classList.add("is-in");
        observer.unobserve(entry.target);
      });
    },
    { threshold: 0.05, rootMargin: "0px 0px -24px 0px" }
  );

  belowFold.forEach((el) => observer.observe(el));
})();
