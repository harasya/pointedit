(() => {
  const demo = document.getElementById("demo");
  if (demo) {
    const target = document.getElementById("demo-target");
    const status = document.getElementById("demo-status");
    const approve = document.getElementById("demo-approve");
    const reject = document.getElementById("demo-reject");
    const chips = [...demo.querySelectorAll(".chip")];
    const diffs = [...demo.querySelectorAll(".diff")];
    const originalStatus = status.textContent;
    let current = "hero";
    let state = "pending";

    const select = (chip) => {
      current = chip.dataset.section;
      chips.forEach((c) => c.classList.toggle("is-on", c === chip));
      target.textContent = chip.dataset.selector;
      diffs.forEach((d) => {
        d.hidden = d.id !== chip.dataset.diff;
      });
      state = "pending";
      status.textContent = originalStatus;
      approve.textContent = "Approve";
      reject.textContent = "Reject";
      approve.disabled = false;
      reject.disabled = false;
    };

    chips.forEach((chip) => chip.addEventListener("click", () => select(chip)));

    approve.addEventListener("click", () => {
      if (state !== "pending") return;
      state = "approved";
      const label = target.textContent;
      status.textContent = `Approved ${label}. File written, backup kept.`;
      approve.disabled = true;
      reject.disabled = true;
      approve.textContent = "Approved";
    });

    reject.addEventListener("click", () => {
      if (state !== "pending") return;
      state = "rejected";
      status.textContent = `Rejected ${target.textContent}. Source untouched.`;
      approve.disabled = true;
      reject.disabled = true;
      reject.textContent = "Rejected";
    });

    select(chips.find((c) => c.dataset.section === current) || chips[0]);
  }

  const revealEls = [...document.querySelectorAll(".reveal")];
  if (!("IntersectionObserver" in window) || revealEls.length === 0) {
    revealEls.forEach((el) => el.classList.add("is-in"));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const siblings = [...entry.target.parentElement.children].filter((el) =>
          el.classList.contains("reveal")
        );
        const index = Math.max(0, siblings.indexOf(entry.target));
        entry.target.style.transitionDelay = `${index * 70}ms`;
        entry.target.classList.add("is-in");
        observer.unobserve(entry.target);
      });
    },
    { threshold: 0.15 }
  );

  revealEls.forEach((el) => observer.observe(el));
})();
