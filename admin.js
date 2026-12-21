const topicLabels = {
  ai: "LLMs & models", agents: "MCP, prompts & agent tools", onion: "Onion services & Tor",
  security: "Cybersecurity: attack & defense", marketing: "Digital marketing",
  privacy: "Privacy", blockchain: "Blockchain", workshops: "Workshops",
};
const topicForm = document.querySelector("#topic-form");
const topicList = document.querySelector("#managed-topics");
const postForm = document.querySelector("#post-form");
const postList = document.querySelector("#managed-posts");
const postEmpty = document.querySelector("#post-empty");
const resourceList = document.querySelector("#managed-resources");
const resourceEmpty = document.querySelector("#resource-empty");
const subscriberRows = document.querySelector("#subscriber-rows");
const subscriberEmpty = document.querySelector("#subscriber-empty");
const statusMessage = document.querySelector("#manager-status");
const resourceForm = document.querySelector("#resource-form");
const siteSettingsForm = document.querySelector("#site-settings-form");
let csrfToken = "";
let statusTimeout;

function showStatus(message, isError = false) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("is-error", isError);
  window.clearTimeout(statusTimeout);
  statusTimeout = window.setTimeout(() => { statusMessage.textContent = ""; }, 5000);
}

async function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set("Accept", "application/json");
  if (options.body) headers.set("Content-Type", "application/json");
  if (csrfToken) headers.set("X-CSRF-Token", csrfToken);
  const response = await fetch(path, { ...options, headers, credentials: "same-origin" });
  if (response.status === 401) {
    window.location.assign("/account");
    throw new Error("Your admin session ended. Sign in again.");
  }
  const contentType = response.headers.get("Content-Type") || "";
  if (!response.ok) {
    const result = contentType.includes("application/json") ? await response.json() : {};
    throw new Error(result.error || `Request failed (${response.status}).`);
  }
  return contentType.includes("application/json") ? response.json() : response;
}

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function actionButton(label, className, onClick) {
  const button = makeElement("button", className, label);
  button.type = "button";
  button.addEventListener("click", onClick);
  return button;
}

async function loadTopics() {
  const { topics } = await api("/api/admin/content", { headers: { "X-CSRF-Token": csrfToken } });
  topicList.replaceChildren();
  document.querySelector("#topic-count").textContent = String(topics.length);
  for (const topic of topics) {
    const item = makeElement("div", "managed-item");
    const icon = makeElement("span", "managed-item-icon", topic.icon || "✳");
    const copy = makeElement("span", "managed-item-copy");
    copy.append(makeElement("b", "", topic.title));
    copy.append(makeElement("small", "", `${topicLabels[topic.category] || "Uncategorized"} · ${topic.description}`));
    const actions = makeElement("span", "managed-item-actions");
    actions.append(actionButton("Edit", "", () => editTopic(topic)));
    actions.append(actionButton("Delete", "delete-item", () => deleteTopic(topic)));
    item.append(icon, copy, actions);
    topicList.append(item);
  }
}

async function loadSiteSettings() {
  const { site } = await api("/api/admin/content");
  for (const input of document.querySelectorAll("[data-site-setting]")) {
    input.value = site[input.dataset.siteSetting] || "";
  }
}

siteSettingsForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const settings = {};
  for (const input of document.querySelectorAll("[data-site-setting]")) {
    settings[input.dataset.siteSetting] = input.value.trim();
  }
  try {
    await api("/api/admin/site-settings", { method: "PUT", body: JSON.stringify(settings) });
    showStatus("Homepage copy saved.");
  } catch (error) {
    showStatus(error.message, true);
  }
});

function editTopic(topic) {
  document.querySelector("#topic-id").value = topic.id;
  document.querySelector("#topic-title").value = topic.title;
  document.querySelector("#topic-category").value = topic.category;
  document.querySelector("#topic-description").value = topic.description;
  document.querySelector("#topic-icon").value = topic.icon || "";
  topicForm.hidden = false;
  document.querySelector("#topic-title").focus();
}

function closeTopicForm() {
  topicForm.reset();
  document.querySelector("#topic-id").value = "";
  topicForm.hidden = true;
}

async function loadPosts() {
  const { posts } = await api("/api/admin/content");
  postList.replaceChildren();
  postEmpty.hidden = posts.length > 0;
  document.querySelector("#post-count").textContent = String(posts.length);
  for (const post of posts) {
    const item = makeElement("div", "managed-item");
    const icon = makeElement("span", "managed-item-icon", post.status === "published" ? "↗" : "…");
    const copy = makeElement("span", "managed-item-copy");
    copy.append(makeElement("b", "", post.title));
    copy.append(makeElement("small", "", `${topicLabels[post.category] || "Uncategorized"} · ${post.status === "published" ? "Published" : "Draft"}`));
    const actions = makeElement("span", "managed-item-actions");
    actions.append(actionButton("Edit", "", () => editPost(post)));
    actions.append(actionButton("Delete", "delete-item", async () => {
      if (!window.confirm(`Delete "${post.title}" permanently?`)) return;
      try {
        await api(`/api/admin/posts/${encodeURIComponent(post.id)}`, { method: "DELETE" });
        await loadPosts();
        showStatus("Post deleted.");
      } catch (error) {
        showStatus(error.message, true);
      }
    }));
    item.append(icon, copy, actions);
    postList.append(item);
  }
}

function editPost(post) {
  document.querySelector("#post-id").value = post.id;
  document.querySelector("#post-title").value = post.title;
  document.querySelector("#post-category").value = post.category;
  document.querySelector("#post-excerpt").value = post.excerpt;
  document.querySelector("#post-body").value = post.body;
  document.querySelector("#post-status").value = post.status;
  postForm.hidden = false;
  document.querySelector("#post-title").focus();
}

function closePostForm() {
  postForm.reset();
  document.querySelector("#post-id").value = "";
  postForm.hidden = true;
}

document.querySelector("#add-post-button").addEventListener("click", () => {
  closePostForm();
  postForm.hidden = false;
  document.querySelector("#post-title").focus();
});
document.querySelector("#cancel-post-button").addEventListener("click", closePostForm);
postForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const id = document.querySelector("#post-id").value;
  const data = {
    title: document.querySelector("#post-title").value.trim(),
    category: document.querySelector("#post-category").value,
    excerpt: document.querySelector("#post-excerpt").value.trim(),
    body: document.querySelector("#post-body").value.trim(),
    status: document.querySelector("#post-status").value,
  };
  try {
    await api(id ? `/api/admin/posts/${encodeURIComponent(id)}` : "/api/admin/posts", {
      method: id ? "PUT" : "POST", body: JSON.stringify(data),
    });
    await loadPosts();
    closePostForm();
    showStatus(id ? "Post updated." : "Post saved.");
  } catch (error) {
    showStatus(error.message, true);
  }
});

async function deleteTopic(topic) {
  if (!window.confirm(`Delete "${topic.title}" from the website?`)) return;
  try {
    await api(`/api/admin/topics/${encodeURIComponent(topic.id)}`, { method: "DELETE" });
    await loadTopics();
    showStatus("Topic removed from the website.");
  } catch (error) {
    showStatus(error.message, true);
  }
}

document.querySelector("#add-topic-button").addEventListener("click", () => {
  closeTopicForm();
  topicForm.hidden = false;
  document.querySelector("#topic-title").focus();
});
document.querySelector("#cancel-topic-button").addEventListener("click", closeTopicForm);
topicForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const id = document.querySelector("#topic-id").value;
  const data = {
    title: document.querySelector("#topic-title").value.trim(),
    category: document.querySelector("#topic-category").value,
    description: document.querySelector("#topic-description").value.trim(),
    icon: document.querySelector("#topic-icon").value.trim() || "✳",
  };
  try {
    await api(id ? `/api/admin/topics/${encodeURIComponent(id)}` : "/api/admin/topics", {
      method: id ? "PUT" : "POST", body: JSON.stringify(data),
    });
    await loadTopics();
    closeTopicForm();
    showStatus(id ? "Topic updated." : "Topic added to the website.");
  } catch (error) {
    showStatus(error.message, true);
  }
});

async function loadResources() {
  const { resources } = await api("/api/admin/content");
  resourceList.replaceChildren();
  resourceEmpty.hidden = resources.length > 0;
  document.querySelector("#resource-count").textContent = String(resources.length);
  for (const resource of resources) {
    const item = makeElement("div", "managed-item");
    const icon = makeElement("span", "managed-item-icon", resource.file_name ? "↓" : "↗");
    const copy = makeElement("span", "managed-item-copy");
    copy.append(makeElement("b", "", resource.title));
    copy.append(makeElement("small", "", `${topicLabels[resource.category] || "Uncategorized"} · ${resource.file_name || resource.url}`));
    const actions = makeElement("span", "managed-item-actions");
    if (resource.fileUrl) {
      const download = makeElement("a", "", "Download");
      download.href = resource.fileUrl;
      actions.append(download);
    } else {
      const visit = makeElement("a", "", "Visit");
      visit.href = resource.url;
      visit.target = "_blank";
      visit.rel = "noopener noreferrer";
      actions.append(visit);
    }
    actions.append(actionButton("Edit", "", () => editResource(resource)));
    actions.append(actionButton("Delete", "delete-item", async () => {
      if (!window.confirm(`Delete "${resource.title}" from the website?`)) return;
      try {
        await api(`/api/admin/resources/${encodeURIComponent(resource.id)}`, { method: "DELETE" });
        await loadResources();
        showStatus("Resource deleted.");
      } catch (error) {
        showStatus(error.message, true);
      }
    }));
    item.append(icon, copy, actions);
    resourceList.append(item);
  }
}

function editResource(resource) {
  document.querySelector("#resource-id").value = resource.id;
  document.querySelector("#resource-title").value = resource.title;
  document.querySelector("#resource-category").value = resource.category;
  document.querySelector("#resource-description").value = resource.description;
  document.querySelector("#resource-url").value = resource.url || "";
  document.querySelector("#resource-source").value = resource.source || "";
  document.querySelector("#resource-file-field").hidden = true;
  document.querySelector("#resource-submit").textContent = "Save resource";
  document.querySelector("#cancel-resource-button").hidden = false;
  document.querySelector("#resource-title").focus();
}

function closeResourceForm() {
  resourceForm.reset();
  document.querySelector("#resource-id").value = "";
  document.querySelector("#resource-file-field").hidden = false;
  document.querySelector("#resource-submit").textContent = "Add resource";
  document.querySelector("#cancel-resource-button").hidden = true;
}

document.querySelector("#cancel-resource-button").addEventListener("click", closeResourceForm);

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.onerror = () => reject(new Error("Could not read the selected file."));
    reader.readAsDataURL(file);
  });
}

document.querySelector("#resource-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const id = document.querySelector("#resource-id").value;
  const file = document.querySelector("#resource-file").files[0];
  const url = document.querySelector("#resource-url").value.trim();
  if (!id && !url && !file) {
    showStatus("Add an HTTPS link, choose a file, or do both.", true);
    return;
  }
  if (file && file.size > 5 * 1024 * 1024) {
    showStatus("That file is over the 5 MB upload limit.", true);
    return;
  }
  const submitButton = form.querySelector("button[type='submit']");
  submitButton.disabled = true;
  try {
    const body = {
      title: document.querySelector("#resource-title").value.trim(),
      category: document.querySelector("#resource-category").value,
      description: document.querySelector("#resource-description").value.trim(),
      url,
      source: document.querySelector("#resource-source").value.trim(),
    };
    if (file && !id) {
      body.fileName = file.name;
      body.fileData = await readFileAsBase64(file);
    }
    await api(id ? `/api/admin/resources/${encodeURIComponent(id)}` : "/api/admin/resources", {
      method: id ? "PUT" : "POST", body: JSON.stringify(body),
    });
    closeResourceForm();
    await loadResources();
    showStatus(id ? "Resource updated." : "Resource published on the website.");
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    submitButton.disabled = false;
  }
});

async function loadSocialLinks() {
  const { social } = await api("/api/admin/content");
  for (const input of document.querySelectorAll("[data-social-input]")) {
    input.value = social[input.dataset.socialInput] || "";
  }
}

document.querySelector("#social-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const social = {};
  for (const input of document.querySelectorAll("[data-social-input]")) {
    social[input.dataset.socialInput] = input.value.trim();
  }
  try {
    await api("/api/admin/social", { method: "PUT", body: JSON.stringify(social) });
    showStatus("Social profile links saved.");
  } catch (error) {
    showStatus(error.message, true);
  }
});

async function loadSubscribers() {
  const { subscribers, activeCount } = await api("/api/admin/subscribers");
  document.querySelector("#subscriber-count").textContent = String(activeCount);
  subscriberRows.replaceChildren();
  subscriberEmpty.hidden = subscribers.length > 0;
  for (const subscriber of subscribers) {
    const row = document.createElement("tr");
    const email = makeElement("td", "", subscriber.email);
    const goals = makeElement("td", "", subscriber.goals.map((goal) => topicLabels[goal] || goal).join(", ") || "No interests selected");
    const joined = makeElement("td", "", new Date(subscriber.created_at).toLocaleDateString());
    const status = makeElement("td", "", subscriber.status === "active" ? "Community" : "Unsubscribed");
    status.className = subscriber.status === "active" ? "subscriber-status" : "subscriber-status is-inactive";
    const actions = makeElement("td", "subscriber-actions");
    actions.append(actionButton("Remove", "delete-item", async () => {
      if (!window.confirm(`Permanently remove ${subscriber.email} from the subscriber list?`)) return;
      try {
        await api(`/api/admin/subscribers/${subscriber.id}`, { method: "DELETE" });
        await loadSubscribers();
        showStatus("Subscriber removed.");
      } catch (error) {
        showStatus(error.message, true);
      }
    }));
    row.append(email, goals, joined, status, actions);
    subscriberRows.append(row);
  }
}

document.querySelector("#update-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = document.querySelector("#send-update-button");
  const result = document.querySelector("#update-result");
  const subject = document.querySelector("#update-subject").value.trim();
  const message = document.querySelector("#update-message").value.trim();
  if (!window.confirm("Send this update to all active members who opted in to community emails?")) return;
  button.disabled = true;
  result.textContent = "Sending…";
  result.classList.remove("is-error");
  try {
    const outcome = await api("/api/admin/updates", {
      method: "POST",
      body: JSON.stringify({ subject, message }),
    });
    result.textContent = `Delivered: ${outcome.delivered}. Failed: ${outcome.failed}.`;
    if (outcome.failed) result.classList.add("is-error");
    else form.reset();
  } catch (error) {
    result.textContent = error.message;
    result.classList.add("is-error");
  } finally {
    button.disabled = false;
  }
});

async function loadEmailStatus() {
  const status = document.querySelector("#email-delivery-status");
  const sendButton = document.querySelector("#send-update-button");
  try {
    const result = await api("/api/services");
    status.textContent = result.emailEnabled
      ? "Email delivery is configured. Updates will be sent to active, opted-in members."
      : "Email delivery is not connected yet. Configure your email provider before sending updates.";
    status.classList.toggle("is-ready", result.emailEnabled);
    sendButton.disabled = !result.emailEnabled;
  } catch (error) {
    status.textContent = error.message || "Could not check email delivery status.";
    sendButton.disabled = true;
  }
}

document.querySelector("#export-subscribers").addEventListener("click", async () => {
  try {
    const response = await fetch("/api/admin/subscribers", {
      headers: { Accept: "text/csv", "X-CSRF-Token": csrfToken },
      credentials: "same-origin",
    });
    if (response.status === 401) {
      window.location.assign("/account");
      return;
    }
    if (!response.ok) throw new Error("Could not export the subscriber list.");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await response.blob());
    link.download = "hunger-strike-subscribers.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  } catch (error) {
    showStatus(error.message, true);
  }
});

document.querySelector("#logout-button").addEventListener("click", async () => {
  try {
    await api("/api/logout", { method: "POST", body: "{}" });
    window.location.assign("/account");
  } catch (error) {
    showStatus(error.message, true);
  }
});

async function startDashboard() {
  try {
    const session = await api("/api/session");
    if (!session.authenticated) {
      window.location.replace("/account");
      return;
    }
    csrfToken = session.csrfToken;
    document.querySelector("#admin-identity").textContent = session.email;
    await Promise.all([loadSiteSettings(), loadTopics(), loadPosts(), loadResources(), loadSocialLinks(), loadSubscribers(), loadEmailStatus()]);
  } catch (error) {
    showStatus(error.message || "Unable to load the admin dashboard.", true);
  }
}

startDashboard();
