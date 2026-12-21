const topicLooks = {
  security: ["topic-defense", "DEFEND"], ai: ["topic-ai", "IMAGINE"],
  agents: ["topic-ai", "EXPLORE"], onion: ["topic-privacy", "CONNECT"],
  privacy: ["topic-privacy", "PROTECT"], marketing: ["topic-marketing", "CONNECT"],
  blockchain: ["topic-crypto", "QUESTION"], workshops: ["topic-workshops", "PRACTICE"],
};
const topicNames = {
  security: "CYBERSECURITY", ai: "AI", agents: "AI AGENTS", onion: "ONION SERVICES & TOR",
  privacy: "PRIVACY", marketing: "MARKETING", blockchain: "BLOCKCHAIN", workshops: "WORKSHOPS",
};
const topicGrid = document.querySelector("#topic-grid");
const dispatchGrid = document.querySelector("#dispatch-grid");
const dispatchEmptyState = document.querySelector("#dispatch-empty-state");
const agentLearningItems = document.querySelector("#agent-learning-items");
const resourceGrid = document.querySelector("#resource-grid");
const resourceCards = [...document.querySelectorAll(".resource-card")];
const uploadedResources = document.querySelector("#uploaded-resources");
const filterButtons = [...document.querySelectorAll(".filter-button")];
const searchInput = document.querySelector("#resource-search");
const emptyState = document.querySelector("#empty-state");
const themeToggle = document.querySelector("#theme-toggle");
let activeFilter = "all";
let guideCsrfToken = "";
let guideMember = false;

function setTheme(theme) {
  const isNight = theme === "night";
  document.body.classList.toggle("night-theme", isNight);
  themeToggle.setAttribute("aria-pressed", String(isNight));
  themeToggle.textContent = isNight ? "☼ Day mood" : "☾ Night mood";
  document.querySelector('meta[name="theme-color"]').content = isNight ? "#101710" : "#f5f4ef";
  try {
    localStorage.setItem("hunger-strike-theme", isNight ? "night" : "day");
  } catch {
    // Theme switching still works when browser storage is unavailable.
  }
}

let savedTheme = "day";
try {
  savedTheme = localStorage.getItem("hunger-strike-theme") || "day";
} catch {
  savedTheme = "day";
}
setTheme(savedTheme);
themeToggle.addEventListener("click", () => {
  setTheme(document.body.classList.contains("night-theme") ? "day" : "night");
});

function renderTopics(topics) {
  topicGrid.replaceChildren();
  for (const [index, topic] of topics.entries()) {
    const [look, label] = topicLooks[topic.category] || topicLooks.general;
    const card = document.createElement("a");
    card.className = `topic-card ${look}`;
    card.href = `/topics/${encodeURIComponent(topic.category)}`;
    card.dataset.topic = topic.category;
    const number = document.createElement("span");
    number.className = "topic-number";
    number.textContent = `${String(index + 1).padStart(2, "0")} / ${label}`;
    const icon = document.createElement("span");
    icon.className = "topic-icon";
    icon.textContent = topic.icon || "✳";
    const title = document.createElement("h3");
    title.textContent = topic.title;
    const description = document.createElement("p");
    description.textContent = topic.description;
    const arrow = document.createElement("span");
    arrow.className = "card-arrow";
    arrow.setAttribute("aria-hidden", "true");
    arrow.textContent = "↗";
    card.append(number, icon, title, description, arrow);
    topicGrid.append(card);
  }
}

function renderPosts(posts) {
  dispatchGrid.replaceChildren();
  dispatchEmptyState.hidden = posts.length > 0;
  for (const [index, post] of posts.entries()) {
    const categoryLook = ["privacy", "onion"].includes(post.category)
      ? "privacy"
      : ["ai", "agents"].includes(post.category)
        ? "ai"
        : post.category === "marketing"
          ? "marketing"
          : post.category === "blockchain"
            ? "crypto"
            : "defense";
    const card = document.createElement("a");
    card.className = "dispatch-card";
    card.href = `/posts/${encodeURIComponent(post.id)}`;
    const art = document.createElement("div");
    art.className = `dispatch-art dispatch-art-${categoryLook}`;
    art.setAttribute("aria-hidden", "true");
    const artMark = document.createElement("span");
    artMark.textContent = post.category === "privacy" ? "◈" : categoryLook === "ai" ? "✳" : "</>";
    art.append(artMark, document.createElement("i"), document.createElement("i"), document.createElement("i"));
    const meta = document.createElement("div");
    meta.className = "dispatch-meta";
    const category = document.createElement("span");
    category.textContent = `${topicNames[post.category] || "FIELD NOTE"} / FIELD NOTE`;
    const number = document.createElement("span");
    number.textContent = String(index + 1).padStart(2, "0");
    meta.append(category, number);
    const title = document.createElement("h3");
    title.textContent = post.title;
    const excerpt = document.createElement("p");
    excerpt.textContent = post.excerpt;
    const readLink = document.createElement("span");
    readLink.className = "dispatch-read";
    readLink.textContent = "Read the full story ↗";
    card.append(art, meta, title, excerpt, readLink);
    dispatchGrid.append(card);
  }
}

function renderSiteCopy(site) {
  const targets = {
    announcement: "announcement-text",
    hero_eyebrow: "hero-eyebrow",
    hero_title_first: "hero-title-first",
    hero_title_second: "hero-title-second",
    hero_intro: "hero-intro",
    newsletter_title_first: "newsletter-title-first",
    newsletter_title_second: "newsletter-title-second",
    newsletter_intro: "newsletter-intro",
    about: "about-copy",
  };
  for (const [key, id] of Object.entries(targets)) {
    if (typeof site?.[key] === "string") document.getElementById(id).textContent = site[key];
  }
}

function renderAgentLearningItems(posts) {
  const learningPosts = posts.filter((post) => post.category === "ai" || post.category === "agents");
  if (!learningPosts.length) return;
  agentLearningItems.replaceChildren(...learningPosts.map((post) => {
    const button = document.createElement("a");
    button.className = "agent-resource";
    button.href = `/posts/${encodeURIComponent(post.id)}`;
    const icon = document.createElement("span");
    icon.className = "agent-resource-icon";
    icon.textContent = post.category === "ai" ? "LLM" : "AI";
    const copy = document.createElement("span");
    const title = document.createElement("b");
    title.textContent = post.title;
    const excerpt = document.createElement("small");
    excerpt.textContent = post.excerpt;
    copy.append(title, excerpt);
    const arrow = document.createElement("span");
    arrow.className = "agent-resource-arrow";
    arrow.textContent = "↗";
    button.append(icon, copy, arrow);
    return button;
  }));
}

function makeResourceCard(resource) {
  const card = document.createElement("a");
  card.className = "resource-card";
  const href = resource.fileUrl || resource.url;
  card.href = href;
  if (href.startsWith("https://")) {
    card.target = "_blank";
    card.rel = "noopener noreferrer";
  }
  if (resource.fileUrl) card.download = "";
  card.dataset.category = resource.category;
  card.dataset.search = `${resource.title} ${resource.description} ${resource.source || ""} ${resource.category}`.toLowerCase();
  const top = document.createElement("div");
  top.className = "resource-top";
  const tag = document.createElement("span");
  tag.className = `resource-tag tag-${resource.category === "agents" ? "ai" : resource.category}`;
  tag.textContent = `${resource.category.toUpperCase()} / ${resource.fileUrl ? "DOWNLOAD" : "RESOURCE"}`;
  const external = document.createElement("span");
  external.className = "resource-external";
  external.textContent = "↗";
  top.append(tag, external);
  const title = document.createElement("h3");
  title.textContent = resource.title;
  const description = document.createElement("p");
  description.textContent = resource.description;
  const action = document.createElement("span");
  action.className = "resource-card-action";
  action.textContent = resource.fileUrl ? `Download ${resource.fileName || "file"} ↗` : `Explore ${resource.source || "resource"} ↗`;
  card.append(top, title, description, action);
  return card;
}

function updateResources() {
  const query = searchInput.value.trim().toLowerCase();
  let visibleCount = 0;
  for (const card of resourceCards) {
    const matchesCategory = activeFilter === "all" || card.dataset.category === activeFilter;
    const matchesQuery = !query || `${card.dataset.search} ${card.textContent}`.toLowerCase().includes(query);
    card.hidden = !(matchesCategory && matchesQuery);
    if (!card.hidden) visibleCount += 1;
  }
  emptyState.hidden = visibleCount > 0;
}

async function loadSiteContent() {
  try {
    const [contentResponse, servicesResponse, sessionResponse] = await Promise.all([
      fetch("/api/public/content", { headers: { Accept: "application/json" } }),
      fetch("/api/services", { headers: { Accept: "application/json" } }),
      fetch("/api/session", { headers: { Accept: "application/json" }, credentials: "same-origin" }),
    ]);
    if (!contentResponse.ok || !servicesResponse.ok || !sessionResponse.ok) throw new Error("Hunger Strike content is temporarily unavailable.");
    const content = await contentResponse.json();
    const services = await servicesResponse.json();
    const session = await sessionResponse.json();
    guideCsrfToken = session.csrfToken || "";
    guideMember = session.authenticated && session.role === "subscriber";
    renderSiteCopy(content.site);
    renderTopics(content.topics);
    renderPosts(content.posts);
    renderAgentLearningItems(content.posts);
    resourceGrid.replaceChildren(...content.resources.map(makeResourceCard));
    resourceCards.splice(0, resourceCards.length, ...resourceGrid.querySelectorAll(".resource-card"));
    uploadedResources.replaceChildren();
    for (const [platform, href] of Object.entries(content.social)) {
      const card = [...document.querySelectorAll("[data-social]")].find((item) => item.dataset.social === platform);
      if (card && typeof href === "string" && href.startsWith("https://")) card.href = href;
    }
    document.querySelector("#email-service-status").textContent = services.emailEnabled
      ? "Community email updates are configured · Future discounts are planned, not active yet."
      : "Community email updates are being prepared · Future discounts are planned, not active yet.";
    const guideQuestion = document.querySelector("#guide-question");
    const guideSubmit = document.querySelector("#guide-submit");
    const guideAccessNote = document.querySelector("#guide-access-note");
    if (!services.aiEnabled) {
      guideQuestion.disabled = true;
      guideSubmit.disabled = true;
      guideQuestion.placeholder = "The learning guide is being prepared. Please check back soon.";
      guideAccessNote.textContent = "The learning guide is being prepared. Please check back soon.";
    } else if (!guideMember) {
      guideQuestion.disabled = true;
      guideSubmit.disabled = true;
      guideQuestion.placeholder = "Sign in to use the member learning guide.";
      guideAccessNote.replaceChildren(
        document.createTextNode("The learning guide is for active members. "),
        Object.assign(document.createElement("a"), { href: "/account", textContent: "Sign in or join free" }),
        document.createTextNode("."),
      );
    } else {
      guideQuestion.disabled = false;
      guideSubmit.disabled = false;
      guideAccessNote.textContent = "Member access is active for this account.";
    }
    updateResources();
  } catch (error) {
    console.error("Could not load site content.", error);
    emptyState.hidden = false;
    emptyState.textContent = error.message || "Could not load resources. Please try again.";
  }
}

loadSiteContent();

for (const button of filterButtons) {
  button.addEventListener("click", () => {
    activeFilter = button.dataset.filter;
    for (const filterButton of filterButtons) {
      const selected = filterButton === button;
      filterButton.classList.toggle("is-active", selected);
      filterButton.setAttribute("aria-pressed", String(selected));
    }
    updateResources();
  });
}

const guideForm = document.querySelector("#guide-form");
const guideAnswer = document.querySelector("#guide-answer");
guideForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const question = document.querySelector("#guide-question");
  const button = document.querySelector("#guide-submit");
  button.disabled = true;
  guideAnswer.hidden = false;
  guideAnswer.textContent = "Thinking…";
  try {
    const response = await fetch("/api/ai-guide", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-CSRF-Token": guideCsrfToken,
      },
      credentials: "same-origin",
      body: JSON.stringify({ message: question.value.trim() }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "The learning guide is unavailable right now.");
    guideAnswer.textContent = result.answer;
  } catch (error) {
    guideAnswer.textContent = error.message || "The learning guide is unavailable right now.";
  } finally {
    button.disabled = false;
  }
});
searchInput.addEventListener("input", updateResources);
document.addEventListener("keydown", (event) => {
  if (event.key === "/" && !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) {
    event.preventDefault();
    searchInput.focus();
  }
  if (event.key === "Escape" && document.activeElement === searchInput) {
    searchInput.value = "";
    searchInput.blur();
    updateResources();
  }
});

const menuToggle = document.querySelector(".menu-toggle");
const primaryNav = document.querySelector("#primary-nav");
menuToggle.addEventListener("click", () => {
  const isOpen = menuToggle.getAttribute("aria-expanded") === "true";
  menuToggle.setAttribute("aria-expanded", String(!isOpen));
  primaryNav.classList.toggle("is-open", !isOpen);
});
primaryNav.addEventListener("click", (event) => {
  if (event.target.closest("a")) {
    primaryNav.classList.remove("is-open");
    menuToggle.setAttribute("aria-expanded", "false");
  }
});

