//  STORAGE KEYS

const KEY = {
  users:         "vibe_users",
  posts:         "vibe_posts",
  comments:      "vibe_comments",
  likes:         "vibe_likes",
  reposts:       "vibe_reposts",
  bookmarks:     "vibe_bookmarks",
  messages:      "vibe_messages",
  followers:     "vibe_followers",
  notifications: "vibe_notifications",
  session:       "vibe_session",
  theme:         "vibe_theme",
};


//  STORAGE HELPERS 

const save = (key, data) => localStorage.setItem(key, JSON.stringify(data));
const load = (key) => JSON.parse(localStorage.getItem(key) || "[]");

const saveSession  = (user) => localStorage.setItem(KEY.session, JSON.stringify(user));
const loadSession  = ()     => JSON.parse(localStorage.getItem(KEY.session) || "null");
const clearSession = ()     => localStorage.removeItem(KEY.session);

const uid = (prefix) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;


//  SESSION 

let currentUser = null;

const freshUser = () => {
  const s = loadSession();
  if (!s) return null;
  return load(KEY.users).find(u => u.id === s.id) || s;
};


//  USERS 

const createUser = (name, username, email, password) => {
  const user = {
    id: uid("u"), name, username, email, password,
    bio: "", location: "", website: "",
    avatar: null, cover: null, verified: false,
    postsCount: 0, followersCount: 0, followingCount: 0,
    joinDate: new Date().toISOString(),
  };
  const users = load(KEY.users);
  users.push(user);
  save(KEY.users, users);
  return user;
};

const updateUser = (id, changes) => {
  const users = load(KEY.users);
  const i = users.findIndex(u => u.id === id);
  if (i === -1) return null;
  Object.assign(users[i], changes);
  save(KEY.users, users);
  if (currentUser?.id === id) { saveSession(users[i]); currentUser = users[i]; }
  return users[i];
};

const findUserById       = (id)       => load(KEY.users).find(u => u.id === id) || null;
const findUserByEmail    = (email)    => load(KEY.users).find(u => u.email.toLowerCase() === email.toLowerCase()) || null;
const findUserByUsername = (username) => load(KEY.users).find(u => u.username.toLowerCase() === username.toLowerCase()) || null;
const allUsers           = ()         => load(KEY.users);


//  POSTS 

const createPost = (userId, content, images = []) => {
  const post = {
    id: uid("p"), userId, content, images,
    hashtags: extractHashtags(content),
    likesCount: 0, commentsCount: 0, repostsCount: 0,
    createdAt: new Date().toISOString(), editedAt: null, deleted: false,
  };
  const posts = load(KEY.posts);
  posts.unshift(post);
  save(KEY.posts, posts);
  const u = findUserById(userId);
  if (u) updateUser(userId, { postsCount: (u.postsCount || 0) + 1 });
  return post;
};

const findPostById    = (id)     => load(KEY.posts).find(p => p.id === id) || null;
const allPostsSorted  = ()       => load(KEY.posts).filter(p => !p.deleted).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
const postsByUser     = (userId) => allPostsSorted().filter(p => p.userId === userId);

const followingPosts = (userId) => {
  const ids = load(KEY.followers).filter(f => f.followerId === userId).map(f => f.followingId);
  ids.push(userId);
  return allPostsSorted().filter(p => ids.includes(p.userId));
};

const editPost = (postId, content) => {
  const posts = load(KEY.posts);
  const i = posts.findIndex(p => p.id === postId);
  if (i === -1) return null;
  posts[i].content  = content;
  posts[i].hashtags = extractHashtags(content);
  posts[i].editedAt = new Date().toISOString();
  save(KEY.posts, posts);
  return posts[i];
};

const deletePost = (postId, userId) => {
  const posts = load(KEY.posts);
  const i = posts.findIndex(p => p.id === postId && p.userId === userId);
  if (i === -1) return false;
  posts[i].deleted = true;
  save(KEY.posts, posts);
  const u = findUserById(userId);
  if (u) updateUser(userId, { postsCount: Math.max(0, (u.postsCount || 1) - 1) });
  return true;
};

const nudgeCount = (postId, field, by) => {
  const posts = load(KEY.posts);
  const i = posts.findIndex(p => p.id === postId);
  if (i === -1) return;
  posts[i][field] = Math.max(0, (posts[i][field] || 0) + by);
  save(KEY.posts, posts);
};

const searchPosts    = (q)   => allPostsSorted().filter(p => p.content.toLowerCase().includes(q.toLowerCase()));
const postsByHashtag = (tag) => allPostsSorted().filter(p => p.hashtags?.includes(tag.toLowerCase()));

const trendingTags = () => {
  const counts = {};
  allPostsSorted().forEach(p => (p.hashtags || []).forEach(t => { counts[t] = (counts[t] || 0) + 1; }));
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([tag, count]) => ({ tag, count }));
};


//  LIKES / REPOSTS / BOOKMARKS 

const toggle = (storeKey, matchFn, makeEntry, postId, countField) => {
  const items = load(storeKey);
  const i = items.findIndex(matchFn);
  if (i > -1) {
    items.splice(i, 1);
    save(storeKey, items);
    nudgeCount(postId, countField, -1);
    return false;
  }
  items.push(makeEntry());
  save(storeKey, items);
  nudgeCount(postId, countField, 1);
  return true;
};

const toggleLike = (userId, postId) =>
  toggle(KEY.likes, l => l.userId === userId && l.postId === postId,
    () => ({ id: uid("l"), userId, postId, createdAt: new Date().toISOString() }),
    postId, "likesCount");

const toggleRepost = (userId, postId) =>
  toggle(KEY.reposts, r => r.userId === userId && r.postId === postId,
    () => ({ id: uid("r"), userId, postId, createdAt: new Date().toISOString() }),
    postId, "repostsCount");

const hasLiked    = (userId, postId) => load(KEY.likes).some(l => l.userId === userId && l.postId === postId);
const hasReposted = (userId, postId) => load(KEY.reposts).some(r => r.userId === userId && r.postId === postId);

const toggleBookmark = (userId, postId) => {
  const items = load(KEY.bookmarks);
  const i = items.findIndex(b => b.userId === userId && b.postId === postId);
  if (i > -1) { items.splice(i, 1); save(KEY.bookmarks, items); return false; }
  items.push({ id: uid("b"), userId, postId, createdAt: new Date().toISOString() });
  save(KEY.bookmarks, items);
  return true;
};

const hasBookmarked = (userId, postId) => load(KEY.bookmarks).some(b => b.userId === userId && b.postId === postId);
const likedPosts    = (userId) => load(KEY.likes).filter(l => l.userId === userId).map(l => findPostById(l.postId)).filter(p => p && !p.deleted);
const repostedPosts = (userId) => load(KEY.reposts).filter(r => r.userId === userId).map(r => findPostById(r.postId)).filter(p => p && !p.deleted);
const bookmarks     = (userId) => load(KEY.bookmarks).filter(b => b.userId === userId).map(b => findPostById(b.postId)).filter(p => p && !p.deleted);


//  COMMENTS 

const addComment = (postId, userId, content) => {
  const comment = { id: uid("c"), postId, userId, content, createdAt: new Date().toISOString(), deleted: false };
  const all = load(KEY.comments);
  all.push(comment);
  save(KEY.comments, all);
  nudgeCount(postId, "commentsCount", 1);
  return comment;
};

const getComments = (postId) =>
  load(KEY.comments).filter(c => c.postId === postId && !c.deleted).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

const deleteComment = (commentId, userId) => {
  const all = load(KEY.comments);
  const i = all.findIndex(c => c.id === commentId && c.userId === userId);
  if (i === -1) return false;
  const postId = all[i].postId;
  all[i].deleted = true;
  save(KEY.comments, all);
  nudgeCount(postId, "commentsCount", -1);
  return true;
};


//  FOLLOWS 

const toggleFollow = (fromId, toId) => {
  if (fromId === toId) return false;
  const all = load(KEY.followers);
  const i = all.findIndex(f => f.followerId === fromId && f.followingId === toId);

  if (i > -1) {
    all.splice(i, 1);
    save(KEY.followers, all);
    const target = findUserById(toId), actor = findUserById(fromId);
    if (target) updateUser(toId, { followersCount: Math.max(0, (target.followersCount || 1) - 1) });
    if (actor)  updateUser(fromId, { followingCount: Math.max(0, (actor.followingCount || 1) - 1) });
    return false;
  }

  all.push({ id: uid("f"), followerId: fromId, followingId: toId, createdAt: new Date().toISOString() });
  save(KEY.followers, all);
  const target = findUserById(toId), actor = findUserById(fromId);
  if (target) updateUser(toId, { followersCount: (target.followersCount || 0) + 1 });
  if (actor)  updateUser(fromId, { followingCount: (actor.followingCount || 0) + 1 });
  return true;
};

const isFollowing  = (fromId, toId) => load(KEY.followers).some(f => f.followerId === fromId && f.followingId === toId);
const getFollowers = (userId) => load(KEY.followers).filter(f => f.followingId === userId).map(f => findUserById(f.followerId)).filter(Boolean);
const getFollowing = (userId) => load(KEY.followers).filter(f => f.followerId === userId).map(f => findUserById(f.followingId)).filter(Boolean);

// suggest all other users the current user isn't following yet, prioritise those who posted
const getSuggested = (userId, limit = 5) => {
  const followingIds = getFollowing(userId).map(u => u.id);
  followingIds.push(userId);

  const postedIds = [...new Set(allPostsSorted().map(p => p.userId))];
  const allOtherIds = allUsers().map(u => u.id).filter(id => !followingIds.includes(id));

  // users who posted come first, then the rest
  const ordered = [
    ...postedIds.filter(id => !followingIds.includes(id)),
    ...allOtherIds.filter(id => !postedIds.includes(id)),
  ];

  return ordered.map(id => findUserById(id)).filter(Boolean).slice(0, limit);
};


//  MESSAGES 

const sendMessage = (fromId, toId, content) => {
  const msg = { id: uid("m"), fromId, toId, content, createdAt: new Date().toISOString(), seen: false, deleted: false };
  const all = load(KEY.messages);
  all.push(msg);
  save(KEY.messages, all);
  return msg;
};

const deleteMessage = (msgId, userId) => {
  const all = load(KEY.messages);
  const i = all.findIndex(m => m.id === msgId && m.fromId === userId);
  if (i === -1) return false;
  all[i].deleted = true;
  save(KEY.messages, all);
  return true;
};

const markSeen = (fromId, toId) => {
  const all = load(KEY.messages);
  all.forEach(m => { if (m.fromId === fromId && m.toId === toId && !m.seen) m.seen = true; });
  save(KEY.messages, all);
};

const getConversation = (id1, id2) =>
  load(KEY.messages)
    .filter(m => !m.deleted && ((m.fromId === id1 && m.toId === id2) || (m.fromId === id2 && m.toId === id1)))
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

const getInbox = (userId) => {
  const msgs = load(KEY.messages)
    .filter(m => !m.deleted && (m.fromId === userId || m.toId === userId))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const seen = new Set();
  const inbox = [];
  msgs.forEach(msg => {
    const otherId = msg.fromId === userId ? msg.toId : msg.fromId;
    if (!seen.has(otherId)) { seen.add(otherId); inbox.push({ otherId, lastMsg: msg }); }
  });
  return inbox;
};


//  NOTIFICATIONS 

const createNotif = (type, actorId, targetId, postId, text) => {
  if (actorId === targetId) return;
  const all = load(KEY.notifications);
  all.unshift({ id: uid("n"), type, actorId, targetId, postId: postId || null, text, read: false, createdAt: new Date().toISOString() });
  if (all.length > 100) all.pop();
  save(KEY.notifications, all);
};

const getNotifs   = (userId) => load(KEY.notifications).filter(n => n.targetId === userId);
const unreadCount = (userId) => getNotifs(userId).filter(n => !n.read).length;

const markAllRead = (userId) => {
  save(KEY.notifications, load(KEY.notifications).map(n => n.targetId === userId ? { ...n, read: true } : n));
};

const deleteNotif = (id) => save(KEY.notifications, load(KEY.notifications).filter(n => n.id !== id));


//  DATE/TIME 

const timeAgo = (dateStr) => {
  const s = Math.floor((Date.now() - new Date(dateStr)) / 1000);
  if (s < 60)     return s + "s";
  if (s < 3600)   return Math.floor(s / 60) + "m";
  if (s < 86400)  return Math.floor(s / 3600) + "h";
  if (s < 604800) return Math.floor(s / 86400) + "d";
  return new Date(dateStr).toLocaleDateString("en-US", { month: "short", day: "numeric" });
};

const fullDate  = (d) => new Date(d).toLocaleDateString("en-US",  { month: "long",  day: "numeric", year: "numeric" });
const clockTime = (d) => new Date(d).toLocaleTimeString("en-US",  { hour: "2-digit", minute: "2-digit" });

const fmtNum = (n) => {
  if (n >= 1e6) return (n / 1e6).toFixed(1) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(1) + "K";
  return String(n);
};

const extractHashtags = (text) =>
  (text.match(/#[\w]+/g) || []).map(h => h.slice(1).toLowerCase());

const renderText = (text) => {
  if (!text) return "";
  return text
    .replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/#([\w]+)/g,  '<span class="hashtag" data-tag="$1">#$1</span>')
    .replace(/@([\w]+)/g,  '<span class="mention">@$1</span>');
};

const initials = (name) => name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();

const makeAvatar = (user, extraClass = "") => {
  const el = document.createElement("div");
  el.className = `avatar-circle ${extraClass}`.trim();
  if (user?.avatar) {
    const img = document.createElement("img");
    img.src = user.avatar; img.alt = user.name;
    el.appendChild(img);
  } else {
    el.textContent = user ? initials(user.name) : "?";
  }
  return el;
};

const fillAvatar = (el, user) => {
  if (!el) return;
  el.innerHTML = "";
  if (user?.avatar) {
    const img = document.createElement("img");
    img.src = user.avatar;
    el.appendChild(img);
  } else if (user) {
    el.textContent = initials(user.name);
  }
};

const refreshBadge = () => {
  if (!currentUser) return;
  const count = unreadCount(currentUser.id);
  document.getElementById("notif-dot")  ?.classList.toggle("hidden", count === 0);
  const badge = document.getElementById("notif-count");
  if (badge) { badge.textContent = count > 99 ? "99+" : String(count); badge.classList.toggle("hidden", count === 0); }
};

const refreshSidebar = () => {
  if (!currentUser) return;
  document.getElementById("sidebar-name").textContent   = currentUser.name;
  document.getElementById("sidebar-handle").textContent = "@" + currentUser.username;
  fillAvatar(document.getElementById("sidebar-user-avatar"), currentUser);
  fillAvatar(document.getElementById("topbar-avatar"),       currentUser);
  fillAvatar(document.getElementById("composer-avatar"),     currentUser);
};

const refreshStats = () => {
  const u = freshUser();
  if (!u) return;
  document.getElementById("w-posts").textContent     = fmtNum(u.postsCount     || 0);
  document.getElementById("w-followers").textContent = fmtNum(u.followersCount || 0);
  document.getElementById("w-following").textContent = fmtNum(u.followingCount || 0);
};

// navigate to any user's profile — works for both own profile and others
const openUserProfile = (userId) => {
  profileId = userId;
  goTo("profile-page");
  loadProfile(userId);
};


// CONFIRMATION

const toast = (msg, type = "ok") => {
  const icons = { ok: "fa-circle-check", err: "fa-circle-exclamation", msg: "fa-circle-info" };
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.innerHTML = `<i class="fa-solid ${icons[type] || icons.ok}"></i>${msg}`;
  document.getElementById("toasts").appendChild(el);
  setTimeout(() => {
    el.style.animation = "slideOut 0.28s ease forwards";
    setTimeout(() => el.remove(), 280);
  }, 3000);
};


//  MODAL 

const openModal = (title, html) => {
  document.getElementById("modal-title").textContent = title;
  document.getElementById("modal-body").innerHTML    = html;
  document.getElementById("modal-overlay").classList.remove("hidden");
};

const closeModal = () => {
  document.getElementById("modal-overlay").classList.add("hidden");
  document.getElementById("modal-body").innerHTML = "";
};


//  NAVIGATION 

let activePage = "home-page";

const goTo = (pageId) => {
  document.querySelectorAll(".page").forEach(p => p.classList.add("hidden"));
  document.getElementById(pageId)?.classList.remove("hidden");
  activePage = pageId;

  document.querySelectorAll(".nav-btn, .bnav-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.page === pageId);
  });

  document.getElementById("sidebar").classList.remove("open");
  document.getElementById("sidebar-dim").classList.add("hidden");

  const loaders = {
    "home-page":          loadHome,
    "explore-page":       loadExplore,
    "notifications-page": loadNotifications,
    "messages-page":      loadInbox,
    "saved-page":         loadSaved,
    "profile-page":       () => loadProfile(currentUser.id),
  };
  loaders[pageId]?.();
};


//  LOADING SCREEN 

const runLoader = (onDone) => {
  const fill   = document.getElementById("loading-fill");
  const text   = document.getElementById("loading-text");
  const labels = ["Loading...", "Getting things ready...", "Almost there...", "Done."];
  let pct = 0;

  const timer = setInterval(() => {
    if (pct >= 100) {
      clearInterval(timer);
      const screen = document.getElementById("loading-screen");
      screen.style.transition = "opacity 0.5s";
      screen.style.opacity    = "0";
      setTimeout(() => { screen.style.display = "none"; onDone(); }, 500);
      return;
    }
    pct = Math.min(100, pct + (pct < 70 ? 2 : pct < 90 ? 0.8 : 0.3) + Math.random() * 0.5);
    fill.style.width  = Math.floor(pct) + "%";
    text.textContent  = labels[Math.floor((pct / 100) * (labels.length - 1))];
  }, 40);
};


//  LOGIN 

const setupLogin = () => {
  document.getElementById("login-eye").addEventListener("click", () => {
    const input = document.getElementById("login-pass");
    input.type  = input.type === "password" ? "text" : "password";
    document.querySelector("#login-eye i").className = input.type === "password" ? "fa-regular fa-eye" : "fa-regular fa-eye-slash";
  });

  document.getElementById("to-register").addEventListener("click", () => {
    document.getElementById("login-page").classList.add("hidden");
    document.getElementById("register-page").classList.remove("hidden");
  });

  document.getElementById("login-btn").addEventListener("click", () => {
    const email    = document.getElementById("login-email").value.trim();
    const password = document.getElementById("login-pass").value;
    const errBox   = document.getElementById("login-error");
    const errMsg   = document.getElementById("login-error-msg");
    errBox.classList.add("hidden");

    if (!email || !password) { errMsg.textContent = "Please fill in all fields."; errBox.classList.remove("hidden"); return; }

    const user = findUserByEmail(email);
    if (!user || user.password !== password) { errMsg.textContent = "Incorrect email or password."; errBox.classList.remove("hidden"); return; }

    saveSession(user);
    currentUser = user;
    startApp();
  });

  document.getElementById("login-pass").addEventListener("keydown", (e) => {
    if (e.key === "Enter") document.getElementById("login-btn").click();
  });
};


//  REGISTER 

const setupRegister = () => {
  document.getElementById("register-eye").addEventListener("click", () => {
    const input = document.getElementById("reg-pass");
    input.type  = input.type === "password" ? "text" : "password";
    document.querySelector("#register-eye i").className = input.type === "password" ? "fa-regular fa-eye" : "fa-regular fa-eye-slash";
  });

  document.getElementById("to-login").addEventListener("click", () => {
    document.getElementById("register-page").classList.add("hidden");
    document.getElementById("login-page").classList.remove("hidden");
  });

  document.getElementById("reg-username").addEventListener("input", function () {
    this.value = this.value.toLowerCase().replace(/[^a-z0-9_]/g, "");
  });

  document.getElementById("register-btn").addEventListener("click", () => {
    const name     = document.getElementById("reg-name").value.trim();
    const username = document.getElementById("reg-username").value.trim();
    const email    = document.getElementById("reg-email").value.trim();
    const password = document.getElementById("reg-pass").value;
    const errBox   = document.getElementById("register-error");
    const errMsg   = document.getElementById("register-error-msg");
    errBox.classList.add("hidden");

    if (!name || !username || !email || !password) { errMsg.textContent = "Please fill in all fields."; errBox.classList.remove("hidden"); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { errMsg.textContent = "Enter a valid email address."; errBox.classList.remove("hidden"); return; }
    if (password.length < 6) { errMsg.textContent = "Password must be at least 6 characters."; errBox.classList.remove("hidden"); return; }
    if (findUserByEmail(email)) { errMsg.textContent = "Email already registered."; errBox.classList.remove("hidden"); return; }
    if (findUserByUsername(username)) { errMsg.textContent = "Username already taken."; errBox.classList.remove("hidden"); return; }

    const user = createUser(name, username, email, password);
    saveSession(user);
    currentUser = user;
    startApp();
  });
};


//  HOME FEED 

let feedMode = "foryou";
let feedPage = 0;
const PER_PAGE = 15;

const loadHome = () => { feedPage = 0; renderFeed(); refreshRightPanel(); };

const renderFeed = () => {
  const container = document.getElementById("feed");
  container.innerHTML = skeletons(4);

  setTimeout(() => {
    const all   = feedMode === "foryou" ? allPostsSorted() : followingPosts(currentUser.id);
    const slice = all.slice(0, (feedPage + 1) * PER_PAGE);
    container.innerHTML = "";

    if (slice.length === 0) {
      container.innerHTML = emptyBox("fa-regular fa-newspaper",
        feedMode === "following" ? "Nothing from people you follow" : "No posts yet",
        feedMode === "following" ? "Follow people to see their posts here." : "Be the first to post!");
      document.getElementById("load-more").classList.add("hidden");
      return;
    }

    slice.forEach(post => { const card = buildCard(post); if (card) container.appendChild(card); });
    document.getElementById("load-more").classList.toggle("hidden", all.length <= slice.length);
  }, 300);
};

const skeletons = (n) => Array(n).fill(`
  <div class="skel-card">
    <div class="skel-circle"></div>
    <div class="skel-lines">
      <div class="skel-line s"></div>
      <div class="skel-line l"></div>
      <div class="skel-line m"></div>
    </div>
  </div>`).join("");

const emptyBox = (icon, title, sub = "") => `
  <div class="empty-box">
    <i class="fa-solid ${icon}"></i>
    <h3>${title}</h3>
    ${sub ? `<p>${sub}</p>` : ""}
  </div>`;


//  COMPOSER 

let composerImages = [];
const EMOJIS = ["😀","😂","😍","😎","🤔","😢","😡","🙏","👍","👎","❤️","🔥","💯","✨","🚀","💡","🎉","💪","👀","🤝","💰","🎯","📱","💻","🌍","⚡","🏆","💬","📸","🎵"];

const setupComposer = () => {
  const textarea = document.getElementById("post-input");
  const counter  = document.getElementById("char-count");
  const postBtn  = document.getElementById("post-btn");
  const emojiBox = document.getElementById("emoji-box");

  textarea.addEventListener("input", () => {
    const left = 280 - textarea.value.length;
    counter.textContent = left;
    counter.className   = left < 20 ? "over" : left < 50 ? "warn" : "";
    postBtn.disabled    = textarea.value.trim().length === 0 || textarea.value.length > 280;
  });

  textarea.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !postBtn.disabled) submitPost();
  });

  document.getElementById("photo-input").addEventListener("change", function () {
    Array.from(this.files).slice(0, 4 - composerImages.length).forEach(file => {
      if (file.size > 4 * 1024 * 1024) { toast("Image must be under 4MB", "err"); return; }
      const reader = new FileReader();
      reader.onload = (e) => { composerImages.push(e.target.result); renderPreviews(); };
      reader.readAsDataURL(file);
    });
    this.value = "";
  });

  document.getElementById("emoji-btn").addEventListener("click", () => {
    if (!emojiBox.innerHTML) {
      const grid = document.createElement("div");
      grid.className = "emoji-grid";
      EMOJIS.forEach(emoji => {
        const btn = document.createElement("button");
        btn.className = "emoji-item";
        btn.textContent = emoji;
        btn.addEventListener("click", () => {
          const pos = textarea.selectionStart || 0;
          textarea.value = textarea.value.slice(0, pos) + emoji + textarea.value.slice(pos);
          textarea.dispatchEvent(new Event("input"));
          textarea.focus();
          emojiBox.classList.add("hidden");
        });
        grid.appendChild(btn);
      });
      emojiBox.appendChild(grid);
    }
    emojiBox.classList.toggle("hidden");
  });

  postBtn.addEventListener("click", submitPost);
};

const renderPreviews = () => {
  const row = document.getElementById("image-row");
  row.innerHTML = "";
  composerImages.forEach((src, i) => {
    const wrap = document.createElement("div");
    wrap.className = "img-preview";
    wrap.innerHTML = `<img src="${src}" alt=""><button class="img-remove"><i class="fa-solid fa-xmark"></i></button>`;
    wrap.querySelector(".img-remove").addEventListener("click", () => { composerImages.splice(i, 1); renderPreviews(); });
    row.appendChild(wrap);
  });
};

const submitPost = () => {
  const textarea = document.getElementById("post-input");
  const content  = textarea.value.trim();
  if (!content) return;

  const post = createPost(currentUser.id, content, [...composerImages]);
  textarea.value = "";
  composerImages = [];
  renderPreviews();
  document.getElementById("char-count").textContent = "280";
  document.getElementById("char-count").className   = "";
  document.getElementById("post-btn").disabled       = true;
  document.getElementById("emoji-box").classList.add("hidden");

  const feed = document.getElementById("feed");
  feed.querySelector(".empty-box")?.remove();
  const card = buildCard(post);
  if (card) feed.insertBefore(card, feed.firstChild);

  refreshStats();
  toast("Post published!", "ok");
};


//  POST CARDS 

const buildCard = (post) => {
  const author = findUserById(post.userId);
  if (!author || post.deleted) return null;

  const liked      = hasLiked(currentUser.id, post.id);
  const reposted   = hasReposted(currentUser.id, post.id);
  const bookmarked = hasBookmarked(currentUser.id, post.id);
  const isMe       = post.userId === currentUser.id;

  const card = document.createElement("article");
  card.className      = "post-card";
  card.dataset.postId = post.id;

  const gridClass = ["", "one", "two", "three", "four"][Math.min(post.images?.length || 0, 4)];
  const imagesHTML = post.images?.length
    ? `<div class="post-images ${gridClass}">${post.images.slice(0, 4).map(src => `<div class="pimg" data-src="${src}"><img src="${src}" alt=""></div>`).join("")}</div>`
    : "";

  const verifiedIcon = author.verified ? '<i class="fa-solid fa-circle-check verified-icon"></i>' : "";
  const editedLabel  = post.editedAt   ? '<span class="edited-label">· edited</span>' : "";

  card.innerHTML = `
    <div class="post-head">
      <div class="post-avatar-slot"></div>
      <div class="post-author">
        <div class="post-name">${author.name}${verifiedIcon}</div>
        <div class="post-handle-time">@${author.username} · ${timeAgo(post.createdAt)}${editedLabel}</div>
      </div>
      ${isMe ? `<button class="options-btn" data-id="${post.id}"><i class="fa-solid fa-ellipsis"></i></button>` : ""}
    </div>
    <div class="post-body">${renderText(post.content)}</div>
    ${imagesHTML}
    <div class="post-actions">
      <button class="act-btn reply"                          data-id="${post.id}"><i class="fa-regular fa-comment"></i><span>${fmtNum(post.commentsCount || 0)}</span></button>
      <button class="act-btn repost ${reposted ? "reposted" : ""}" data-id="${post.id}"><i class="fa-solid fa-retweet"></i><span>${fmtNum(post.repostsCount || 0)}</span></button>
      <button class="act-btn like   ${liked    ? "liked"    : ""}" data-id="${post.id}"><i class="${liked ? "fa-solid" : "fa-regular"} fa-heart"></i><span>${fmtNum(post.likesCount || 0)}</span></button>
      <button class="act-btn save   ${bookmarked ? "saved"  : ""}" data-id="${post.id}"><i class="${bookmarked ? "fa-solid" : "fa-regular"} fa-bookmark"></i></button>
    </div>`;

  const avatarEl = makeAvatar(author, "md-avatar");
  card.querySelector(".post-avatar-slot").appendChild(avatarEl);

  // clicking the avatar or the author name goes to that user's profile
  const nameEl = card.querySelector(".post-name");
  const goToAuthor = (e) => { e.stopPropagation(); openUserProfile(author.id); };
  avatarEl.addEventListener("click", goToAuthor);
  nameEl.addEventListener("click", goToAuthor);
  nameEl.style.cursor = "pointer";

  // Click post body → open detail
  card.addEventListener("click", (e) => {
    if (e.target.closest("button") || e.target.closest(".post-images")) return;
    openPostDetail(post.id);
  });

  // Image viewer
  card.querySelectorAll(".pimg").forEach(el =>
    el.addEventListener("click", (e) => { e.stopPropagation(); openViewer(el.dataset.src); })
  );

  // Like
  card.querySelector(".act-btn.like").addEventListener("click", (e) => {
    e.stopPropagation();
    const btn     = e.currentTarget;
    const nowLiked = toggleLike(currentUser.id, post.id);
    const updated  = findPostById(post.id);
    btn.classList.toggle("liked", nowLiked);
    btn.querySelector("i").className      = nowLiked ? "fa-solid fa-heart" : "fa-regular fa-heart";
    btn.querySelector("span").textContent = fmtNum(updated.likesCount);
    if (nowLiked) {
      btn.querySelector("i").style.transform = "scale(1.4)";
      setTimeout(() => { btn.querySelector("i").style.transform = ""; }, 200);
      if (post.userId !== currentUser.id) { createNotif("like", currentUser.id, post.userId, post.id, `${currentUser.name} liked your post`); refreshBadge(); }
    }
  });

  // Repost
  card.querySelector(".act-btn.repost").addEventListener("click", (e) => {
    e.stopPropagation();
    const btn      = e.currentTarget;
    const nowRepost = toggleRepost(currentUser.id, post.id);
    const updated   = findPostById(post.id);
    btn.classList.toggle("reposted", nowRepost);
    btn.querySelector("span").textContent = fmtNum(updated.repostsCount);
    toast(nowRepost ? "Reposted" : "Repost removed", nowRepost ? "ok" : "msg");
    if (nowRepost && post.userId !== currentUser.id) { createNotif("repost", currentUser.id, post.userId, post.id, `${currentUser.name} reposted your post`); refreshBadge(); }
  });

  // Bookmark
  card.querySelector(".act-btn.save").addEventListener("click", (e) => {
    e.stopPropagation();
    const btn    = e.currentTarget;
    const nowSaved = toggleBookmark(currentUser.id, post.id);
    btn.classList.toggle("saved", nowSaved);
    btn.querySelector("i").className = nowSaved ? "fa-solid fa-bookmark" : "fa-regular fa-bookmark";
    toast(nowSaved ? "Saved to bookmarks" : "Removed from bookmarks", nowSaved ? "ok" : "msg");
  });

  // Reply → open detail
  card.querySelector(".act-btn.reply").addEventListener("click", (e) => { e.stopPropagation(); openPostDetail(post.id); });

  // Options menu (own posts only)
  if (isMe) {
    card.querySelector(".options-btn").addEventListener("click", (e) => { e.stopPropagation(); openOptionsMenu(e, post.id, card); });
  }

  return card;
};

const openOptionsMenu = (e, postId, card) => {
  document.querySelectorAll(".post-dropdown").forEach(d => d.remove());
  const menu = document.createElement("div");
  menu.className = "post-dropdown";
  menu.innerHTML = `
    <div class="drop-item" id="edit-item"><i class="fa-regular fa-pen-to-square"></i> Edit</div>
    <div class="drop-item danger" id="del-item"><i class="fa-regular fa-trash-can"></i> Delete</div>`;
  card.style.position = "relative";
  card.appendChild(menu);
  menu.querySelector("#edit-item").addEventListener("click", (ev) => { ev.stopPropagation(); menu.remove(); openEditPost(postId); });
  menu.querySelector("#del-item").addEventListener("click",  (ev) => { ev.stopPropagation(); menu.remove(); confirmDelete(postId); });
  setTimeout(() => document.addEventListener("click", function close() { menu.remove(); document.removeEventListener("click", close); }, 50));
};

const openEditPost = (postId) => {
  const post = findPostById(postId);
  if (!post) return;
  openModal("Edit Post", `
    <label class="m-label">Edit your post</label>
    <textarea class="m-input" id="edit-textarea" rows="5" maxlength="280">${post.content}</textarea>
    <div class="char-remaining"><span id="edit-left">${280 - post.content.length}</span> remaining</div>
    <button class="m-save-btn" id="save-edit-btn">Save changes</button>`);

  const ta = document.getElementById("edit-textarea");
  ta.addEventListener("input", () => { document.getElementById("edit-left").textContent = 280 - ta.value.length; });
  document.getElementById("save-edit-btn").addEventListener("click", () => {
    const content = ta.value.trim();
    if (!content) { toast("Post cannot be empty", "err"); return; }
    editPost(postId, content);
    closeModal();
    const bodyEl = document.querySelector(`[data-post-id="${postId}"] .post-body`);
    if (bodyEl) bodyEl.innerHTML = renderText(content);
    toast("Post updated", "ok");
  });
};

const confirmDelete = (postId) => {
  openModal("Delete Post", `
    <p class="confirm-msg">Are you sure you want to delete this post? This cannot be undone.</p>
    <div class="confirm-btns">
      <button class="cancel-btn" id="cancel-del">Cancel</button>
      <button class="delete-btn" id="do-del">Delete</button>
    </div>`);
  document.getElementById("cancel-del").addEventListener("click", closeModal);
  document.getElementById("do-del").addEventListener("click", () => {
    deletePost(postId, currentUser.id);
    closeModal();
    const card = document.querySelector(`[data-post-id="${postId}"]`);
    if (card) { card.style.transition = "opacity 0.25s"; card.style.opacity = "0"; setTimeout(() => card.remove(), 250); }
    refreshStats();
    toast("Post deleted", "msg");
  });
};

const openViewer = (src) => {
  document.getElementById("viewer-img").src = src;
  document.getElementById("img-viewer").classList.remove("hidden");
};


//  POST DETAIL 

const openPostDetail = (postId) => {
  const post   = findPostById(postId);
  const author = post ? findUserById(post.userId) : null;
  if (!post || !author) return;

  const liked      = hasLiked(currentUser.id, postId);
  const reposted   = hasReposted(currentUser.id, postId);
  const bookmarked = hasBookmarked(currentUser.id, postId);
  const comments   = getComments(postId);
  const verifiedIcon = author.verified ? '<i class="fa-solid fa-circle-check verified-icon"></i>' : "";

  const imagesHTML = post.images?.length
    ? `<div class="post-images ${["", "one", "two", "three", "four"][Math.min(post.images.length, 4)]}" style="margin-left:0;margin-bottom:12px">
        ${post.images.slice(0, 4).map(src => `<div class="pimg" data-src="${src}"><img src="${src}" alt=""></div>`).join("")}
      </div>`
    : "";

  const avatarHTML = (user, cls) => user?.avatar
    ? `<div class="avatar-circle ${cls}" style="overflow:hidden"><img src="${user.avatar}" alt=""></div>`
    : `<div class="avatar-circle ${cls}">${initials(user?.name || "?")}</div>`;

  const commentsHTML = comments.length === 0
    ? `<div class="empty-comments"><i class="fa-regular fa-comment"></i>No replies yet. Be first.</div>`
    : comments.map(c => {
        const cu = findUserById(c.userId);
        if (!cu) return "";
        const canDelete = c.userId === currentUser.id || post.userId === currentUser.id;
        return `
          <div class="cmt-row" id="cmt-${c.id}">
            ${avatarHTML(cu, "sm-avatar")}
            <div class="cmt-body">
              <div class="cmt-top">
                <span class="cmt-author">${cu.name}</span>
                ${canDelete ? `<button class="del-cmt-btn" data-id="${c.id}"><i class="fa-solid fa-trash"></i></button>` : ""}
              </div>
              <div class="cmt-meta">@${cu.username} · ${timeAgo(c.createdAt)}</div>
              <div class="cmt-text">${renderText(c.content)}</div>
            </div>
          </div>`;
      }).join("");

  openModal("Post", `
    <div class="detail-author" style="cursor:pointer" data-uid="${author.id}">
      ${avatarHTML(author, "md-avatar")}
      <div>
        <div class="detail-name">${author.name}${verifiedIcon}</div>
        <div class="detail-handle">@${author.username}</div>
      </div>
    </div>
    <div class="detail-post-text">${renderText(post.content)}</div>
    ${imagesHTML}
    <div class="detail-timestamp">${clockTime(post.createdAt)} · ${fullDate(post.createdAt)}</div>
    <div class="detail-stats">
      <span><strong id="d-reposts">${fmtNum(post.repostsCount || 0)}</strong> Reposts</span>
      <span><strong id="d-likes">${fmtNum(post.likesCount || 0)}</strong> Likes</span>
      <span><strong id="d-comments">${fmtNum(post.commentsCount || 0)}</strong> Replies</span>
    </div>
    <div class="detail-actions">
      <button class="act-btn reply"><i class="fa-regular fa-comment"></i></button>
      <button class="act-btn repost ${reposted   ? "reposted" : ""}" id="d-repost-btn"><i class="fa-solid fa-retweet"></i></button>
      <button class="act-btn like   ${liked      ? "liked"    : ""}" id="d-like-btn"><i class="${liked ? "fa-solid" : "fa-regular"} fa-heart"></i></button>
      <button class="act-btn save   ${bookmarked ? "saved"    : ""}" id="d-save-btn"><i class="${bookmarked ? "fa-solid" : "fa-regular"} fa-bookmark"></i></button>
    </div>
    <div class="reply-row">
      ${avatarHTML(currentUser, "sm-avatar")}
      <input type="text" class="reply-input" id="reply-input" placeholder="Write a reply..." maxlength="280">
      <button class="reply-btn" id="reply-btn">Reply</button>
    </div>
    <div id="comments-area">${commentsHTML}</div>`);

  // clicking the author row inside the modal goes to their profile
  document.querySelector("#modal-body .detail-author").addEventListener("click", () => {
    closeModal();
    openUserProfile(author.id);
  });

  document.querySelectorAll("#modal-body .pimg").forEach(el =>
    el.addEventListener("click", () => openViewer(el.dataset.src))
  );

  // Like in detail
  document.getElementById("d-like-btn").addEventListener("click", function () {
    const nowLiked = toggleLike(currentUser.id, postId);
    const updated  = findPostById(postId);
    this.classList.toggle("liked", nowLiked);
    this.querySelector("i").className              = nowLiked ? "fa-solid fa-heart" : "fa-regular fa-heart";
    document.getElementById("d-likes").textContent = fmtNum(updated.likesCount);
    if (nowLiked && post.userId !== currentUser.id) { createNotif("like", currentUser.id, post.userId, postId, `${currentUser.name} liked your post`); refreshBadge(); }
    const feedLike = document.querySelector(`[data-post-id="${postId}"] .act-btn.like`);
    if (feedLike) {
      feedLike.classList.toggle("liked", nowLiked);
      feedLike.querySelector("i").className      = nowLiked ? "fa-solid fa-heart" : "fa-regular fa-heart";
      feedLike.querySelector("span").textContent = fmtNum(updated.likesCount);
    }
  });

  // Repost in detail
  document.getElementById("d-repost-btn").addEventListener("click", function () {
    const nowR    = toggleRepost(currentUser.id, postId);
    const updated = findPostById(postId);
    this.classList.toggle("reposted", nowR);
    document.getElementById("d-reposts").textContent = fmtNum(updated.repostsCount);
    toast(nowR ? "Reposted" : "Repost removed", nowR ? "ok" : "msg");
    if (nowR && post.userId !== currentUser.id) { createNotif("repost", currentUser.id, post.userId, postId, `${currentUser.name} reposted your post`); refreshBadge(); }
  });

  // Bookmark in detail
  document.getElementById("d-save-btn").addEventListener("click", function () {
    const nowS = toggleBookmark(currentUser.id, postId);
    this.classList.toggle("saved", nowS);
    this.querySelector("i").className = nowS ? "fa-solid fa-bookmark" : "fa-regular fa-bookmark";
    toast(nowS ? "Saved" : "Removed from bookmarks", nowS ? "ok" : "msg");
  });

  // Submit reply
  const submitReply = () => {
    const input   = document.getElementById("reply-input");
    const content = input.value.trim();
    if (!content) return;

    const comment = addComment(postId, currentUser.id, content);
    input.value   = "";
    if (post.userId !== currentUser.id) { createNotif("comment", currentUser.id, post.userId, postId, `${currentUser.name} replied to your post`); refreshBadge(); }

    const area = document.getElementById("comments-area");
    area.querySelector(".empty-comments")?.remove();

    const row = document.createElement("div");
    row.className = "cmt-row";
    row.id        = `cmt-${comment.id}`;
    row.innerHTML = `
      ${avatarHTML(currentUser, "sm-avatar")}
      <div class="cmt-body">
        <div class="cmt-top">
          <span class="cmt-author">${currentUser.name}</span>
          <button class="del-cmt-btn" data-id="${comment.id}"><i class="fa-solid fa-trash"></i></button>
        </div>
        <div class="cmt-meta">@${currentUser.username} · just now</div>
        <div class="cmt-text">${renderText(content)}</div>
      </div>`;
    row.querySelector(".del-cmt-btn").addEventListener("click", () => handleDeleteComment(comment.id, postId, row));
    area.appendChild(row);
    row.scrollIntoView({ behavior: "smooth", block: "nearest" });

    const updated = findPostById(postId);
    document.getElementById("d-comments").textContent = fmtNum(updated.commentsCount);
    const feedCount = document.querySelector(`[data-post-id="${postId}"] .act-btn.reply span`);
    if (feedCount) feedCount.textContent = fmtNum(updated.commentsCount);
    toast("Reply posted", "ok");
  };

  document.getElementById("reply-btn").addEventListener("click", submitReply);
  document.getElementById("reply-input").addEventListener("keydown", (e) => { if (e.key === "Enter") submitReply(); });
  document.getElementById("reply-input").focus();

  document.querySelectorAll("#comments-area .del-cmt-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const row = document.getElementById(`cmt-${btn.dataset.id}`);
      handleDeleteComment(btn.dataset.id, postId, row);
    });
  });
};

const handleDeleteComment = (commentId, postId, rowEl) => {
  if (!deleteComment(commentId, currentUser.id)) return;
  rowEl?.remove();
  const updated = findPostById(postId);
  const countEl = document.getElementById("d-comments");
  if (countEl) countEl.textContent = fmtNum(updated.commentsCount);
  const feedCount = document.querySelector(`[data-post-id="${postId}"] .act-btn.reply span`);
  if (feedCount) feedCount.textContent = fmtNum(updated.commentsCount);
  toast("Reply deleted", "msg");
};


//  EXPLORE 

const loadExplore = () => { loadTrending(); loadSuggested(); loadRightPanel(); };

const loadTrending = () => {
  const list = document.getElementById("trending-list");
  if (!list) return;
  const tags = trendingTags();
  list.innerHTML = "";
  if (tags.length === 0) { list.innerHTML = '<p class="muted-note">No trending topics yet.</p>'; return; }
  tags.forEach(({ tag, count }) => {
    const chip = document.createElement("div");
    chip.className   = "tag-chip";
    chip.textContent = `#${tag} ${fmtNum(count)}`;
    chip.addEventListener("click", () => runSearch("#" + tag));
    list.appendChild(chip);
  });
};

const loadSuggested = () => {
  const list = document.getElementById("suggested-list");
  if (!list) return;
  const users = getSuggested(currentUser.id, 6);
  list.innerHTML = "";
  if (users.length === 0) { list.innerHTML = '<p class="muted-note">No suggestions yet. Invite friends to join!</p>'; return; }
  users.forEach(u => list.appendChild(buildPersonRow(u)));
};

const buildPersonRow = (user) => {
  const row      = document.createElement("div");
  row.className  = "person-row";
  const following = isFollowing(currentUser.id, user.id);

  const info = document.createElement("div");
  info.className = "person-info";
  info.innerHTML = `
    <div class="person-name">${user.name}${user.verified ? '<i class="fa-solid fa-circle-check verified-icon" style="margin-left:4px"></i>' : ""}</div>
    <div class="person-handle">@${user.username}</div>`;

  const btn = document.createElement("button");
  btn.className   = `follow-btn ${following ? "following" : ""}`;
  btn.textContent = following ? "Following" : "Follow";
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const now = toggleFollow(currentUser.id, user.id);
    btn.textContent = now ? "Following" : "Follow";
    btn.classList.toggle("following", now);
    if (now) { createNotif("follow", currentUser.id, user.id, null, `${currentUser.name} followed you`); toast(`Following @${user.username}`, "ok"); }
    else { toast(`Unfollowed @${user.username}`, "msg"); }
    refreshStats();
  });

  // clicking the row (not the follow btn) goes to that user's profile
  row.addEventListener("click", (e) => {
    if (e.target.closest(".follow-btn")) return;
    openUserProfile(user.id);
  });

  row.appendChild(makeAvatar(user, "md-avatar"));
  row.appendChild(info);
  row.appendChild(btn);
  return row;
};

const runSearch = (query) => {
  const input = document.getElementById("explore-input");
  if (input) input.value = query;
  document.getElementById("explore-default-view").classList.add("hidden");
  document.getElementById("explore-results-view").classList.remove("hidden");

  const q     = query.toLowerCase().trim();
  const isTag = q.startsWith("#");
  const tag   = isTag ? q.slice(1) : q;

  const posts = isTag ? postsByHashtag(tag) : searchPosts(query);
  const users = isTag ? [] : allUsers().filter(u => u.name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q));
  const total = posts.length + users.length;

  document.getElementById("results-count").textContent = `${total} result${total !== 1 ? "s" : ""} for "${query}"`;
  const list = document.getElementById("results-list");
  list.innerHTML = "";
  if (total === 0) { list.innerHTML = emptyBox("fa-solid fa-magnifying-glass", "No results found", "Try a different search."); return; }
  users.forEach(u => list.appendChild(buildPersonRow(u)));
  posts.forEach(p => { const card = buildCard(p); if (card) list.appendChild(card); });
};


//  NOTIFICATIONS 

const NOTIF_ICONS = {
  like:    { icon: "fa-heart",     color: "#E74C3C" },
  comment: { icon: "fa-comment",   color: "#2ECC71" },
  repost:  { icon: "fa-retweet",   color: "#3498DB" },
  follow:  { icon: "fa-user-plus", color: "#9B59B6" },
};

const loadNotifications = () => {
  const list   = document.getElementById("notif-list");
  const notifs = getNotifs(currentUser.id);
  markAllRead(currentUser.id);
  refreshBadge();

  if (notifs.length === 0) { list.innerHTML = emptyBox("fa-regular fa-bell", "No notifications yet", "Activity from others will appear here."); return; }
  list.innerHTML = "";

  notifs.forEach(n => {
    const actor = findUserById(n.actorId);
    if (!actor) return;
    const info    = NOTIF_ICONS[n.type] || NOTIF_ICONS.like;
    const post    = n.postId ? findPostById(n.postId) : null;
    const snippet = post ? `<div class="notif-snippet">${post.content.slice(0, 70)}${post.content.length > 70 ? "…" : ""}</div>` : "";

    const avatarHTML = actor.avatar
      ? `<div class="avatar-circle sm-avatar" style="overflow:hidden"><img src="${actor.avatar}" alt=""></div>`
      : `<div class="avatar-circle sm-avatar">${initials(actor.name)}</div>`;

    const item = document.createElement("div");
    item.className = `notif-item${n.read ? "" : " unread"}`;
    item.innerHTML = `
      <div class="notif-icon" style="background:${info.color}1A;color:${info.color}"><i class="fa-solid ${info.icon}"></i></div>
      ${avatarHTML}
      <div class="notif-content">
        <div class="notif-text"><strong>${actor.name}</strong> ${n.text.replace(actor.name, "").trim()}</div>
        ${snippet}
        <div class="notif-time">${timeAgo(n.createdAt)}</div>
      </div>
      <button class="notif-del-btn" data-id="${n.id}"><i class="fa-solid fa-xmark"></i></button>`;

    item.addEventListener("click", (e) => { if (e.target.closest(".notif-del-btn")) return; if (n.postId) openPostDetail(n.postId); });
    item.querySelector(".notif-del-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      deleteNotif(n.id);
      item.style.transition = "opacity 0.25s";
      item.style.opacity    = "0";
      setTimeout(() => item.remove(), 250);
    });
    list.appendChild(item);
  });
};


//  MESSAGES 

let activeChatId  = null;
let chatPollTimer = null;
let lastMsgCount  = 0;

const loadInbox = () => {
  const list  = document.getElementById("inbox-list");
  const inbox = getInbox(currentUser.id);
  list.innerHTML = "";

  if (inbox.length === 0) {
    list.innerHTML = `<div class="inbox-empty"><i class="fa-regular fa-envelope-open"></i>No conversations yet.</div>`;
    return;
  }

  inbox.forEach(({ otherId, lastMsg }) => {
    const other = findUserById(otherId);
    if (!other) return;
    const isMe    = lastMsg.fromId === currentUser.id;
    const preview = (isMe ? "You: " : "") + lastMsg.content.slice(0, 42) + (lastMsg.content.length > 42 ? "…" : "");

    const row = document.createElement("div");
    row.className    = `convo-item${activeChatId === otherId ? " active" : ""}`;
    row.dataset.conv = otherId;

    const text = document.createElement("div");
    text.className = "convo-text";
    text.innerHTML = `
      <div class="convo-top-row">
        <span class="convo-name">${other.name}</span>
        <span class="convo-time">${timeAgo(lastMsg.createdAt)}</span>
      </div>
      <div class="convo-preview">${preview}</div>`;

    row.appendChild(makeAvatar(other, "md-avatar"));
    row.appendChild(text);
    row.addEventListener("click", () => openChat(otherId));
    list.appendChild(row);
  });
};

const openChat = (otherId) => {
  activeChatId = otherId;
  lastMsgCount = 0;
  const other = findUserById(otherId);
  if (!other) return;

  document.querySelectorAll(".convo-item").forEach(r => r.classList.toggle("active", r.dataset.conv === otherId));
  document.getElementById("no-chat").classList.add("hidden");
  document.getElementById("open-chat").classList.remove("hidden");
  fillAvatar(document.getElementById("chat-user-avatar"), other);
  document.getElementById("chat-user-name").textContent   = other.name;
  document.getElementById("chat-user-handle").textContent = "@" + other.username;
  document.getElementById("inbox").classList.add("hide");
  document.getElementById("chat-area").classList.add("show");

  markSeen(otherId, currentUser.id);
  renderChat(otherId);
  document.getElementById("chat-input").focus();

  stopChatPoll();
  chatPollTimer = setInterval(() => {
    const msgs = getConversation(currentUser.id, activeChatId);
    if (msgs.length !== lastMsgCount) { lastMsgCount = msgs.length; renderChat(activeChatId); loadInbox(); }
  }, 1500);
};

const stopChatPoll = () => { if (chatPollTimer) { clearInterval(chatPollTimer); chatPollTimer = null; } };

const renderChat = (otherId) => {
  const area  = document.getElementById("chat-messages");
  const other = findUserById(otherId);
  const msgs  = getConversation(currentUser.id, otherId);
  lastMsgCount = msgs.length;

  const atBottom = area.scrollHeight - area.scrollTop - area.clientHeight < 80;
  area.innerHTML = "";

  if (msgs.length === 0) { area.innerHTML = `<div class="chat-empty">Send the first message</div>`; return; }

  let lastDate = "";
  msgs.forEach(msg => {
    const isMine  = msg.fromId === currentUser.id;
    const sender  = isMine ? currentUser : other;
    const dateStr = new Date(msg.createdAt).toDateString();

    if (dateStr !== lastDate) {
      lastDate = dateStr;
      const today     = new Date().toDateString();
      const yesterday = new Date(Date.now() - 86400000).toDateString();
      const label     = dateStr === today ? "Today" : dateStr === yesterday ? "Yesterday" : dateStr;
      const div = document.createElement("div");
      div.className = "date-label";
      div.textContent = label;
      area.appendChild(div);
    }

    const row = document.createElement("div");
    row.className = `msg-row ${isMine ? "sent" : "received"}`;

    const av = document.createElement("div");
    av.className = "msg-avatar";
    if (sender?.avatar) { const img = document.createElement("img"); img.src = sender.avatar; av.appendChild(img); }
    else if (sender) { av.textContent = initials(sender.name); }

    const wrap   = document.createElement("div");
    wrap.className = "msg-wrap";

    const bubble = document.createElement("div");
    bubble.className   = `msg-bubble${!isMine && msg.seen ? " seen" : ""}`;
    bubble.textContent = msg.content;

    if (isMine) {
      const delBtn = document.createElement("button");
      delBtn.className = "del-msg-btn";
      delBtn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
      delBtn.addEventListener("click", () => { deleteMessage(msg.id, currentUser.id); renderChat(otherId); loadInbox(); toast("Message deleted", "msg"); });
      bubble.appendChild(delBtn);
    }

    const timeEl = document.createElement("div");
    timeEl.className   = "msg-time";
    timeEl.textContent = clockTime(msg.createdAt);

    wrap.appendChild(bubble);
    wrap.appendChild(timeEl);
    row.appendChild(av);
    row.appendChild(wrap);
    area.appendChild(row);
  });

  if (atBottom) area.scrollTop = area.scrollHeight;
};

const sendChatMsg = () => {
  const input   = document.getElementById("chat-input");
  const content = input.value.trim();
  if (!content || !activeChatId) return;
  sendMessage(currentUser.id, activeChatId, content);
  input.value        = "";
  input.style.height = "auto";
  renderChat(activeChatId);
  loadInbox();
};

const openNewMsg = () => {
  const users = allUsers().filter(u => u.id !== currentUser.id);
  let html = `
    <div class="msg-search-row">
      <i class="fa-solid fa-magnifying-glass"></i>
      <input type="text" class="m-input" id="new-msg-search" placeholder="Search people...">
    </div>
    <div id="new-msg-list">`;
  users.forEach(u => {
    const avHTML = u.avatar
      ? `<div class="avatar-circle md-avatar" style="overflow:hidden"><img src="${u.avatar}" alt=""></div>`
      : `<div class="avatar-circle md-avatar">${initials(u.name)}</div>`;
    html += `<div class="pick-row" data-id="${u.id}">${avHTML}<div><div style="font-size:14px;font-weight:700">${u.name}</div><div style="font-size:12px;color:var(--text-muted)">@${u.username}</div></div></div>`;
  });
  html += "</div>";
  openModal("New Message", html);

  document.querySelectorAll(".pick-row").forEach(row => {
    row.addEventListener("click", () => { closeModal(); goTo("messages-page"); setTimeout(() => openChat(row.dataset.id), 100); });
  });
  document.getElementById("new-msg-search").addEventListener("input", function () {
    const q = this.value.toLowerCase();
    document.querySelectorAll(".pick-row").forEach(row => {
      row.style.display = row.querySelector("div > div").textContent.toLowerCase().includes(q) ? "" : "none";
    });
  });
};

const backToInbox = () => {
  activeChatId = null;
  stopChatPoll();
  document.getElementById("inbox").classList.remove("hide");
  document.getElementById("chat-area").classList.remove("show");
  document.getElementById("open-chat").classList.add("hidden");
  document.getElementById("no-chat").classList.remove("hidden");
};


// PROFILE 

let profileId = null;

const loadProfile = (userId) => {
  profileId  = userId;
  const user = findUserById(userId);
  if (!user) return;
  const isMe = userId === currentUser.id;

  document.getElementById("cover-bg").style.backgroundImage = user.cover ? `url(${user.cover})` : "";
  fillAvatar(document.getElementById("profile-avatar"), user);
  document.getElementById("p-name").textContent   = user.name + (user.verified ? " ✓" : "");
  document.getElementById("p-handle").textContent = "@" + user.username;
  document.getElementById("p-bio").textContent    = user.bio || "";

  const meta = document.getElementById("p-meta");
  meta.innerHTML = "";
  if (user.location) meta.innerHTML += `<span class="meta-item"><i class="fa-solid fa-location-dot"></i> ${user.location}</span>`;
  if (user.website)  meta.innerHTML += `<span class="meta-item"><i class="fa-solid fa-link"></i> ${user.website}</span>`;
  meta.innerHTML += `<span class="meta-item"><i class="fa-regular fa-calendar"></i> Joined ${fullDate(user.joinDate)}</span>`;

  document.getElementById("p-posts").textContent     = fmtNum(user.postsCount     || 0);
  document.getElementById("p-followers").textContent = fmtNum(user.followersCount || 0);
  document.getElementById("p-following").textContent = fmtNum(user.followingCount || 0);

  const actionsEl = document.getElementById("profile-actions");
  actionsEl.innerHTML = "";

  if (isMe) {
    const editBtn = document.createElement("button");
    editBtn.className = "edit-btn";
    editBtn.innerHTML = '<i class="fa-regular fa-pen-to-square"></i> Edit profile';
    editBtn.addEventListener("click", openEditProfile);
    actionsEl.appendChild(editBtn);
  } else {
    const following = isFollowing(currentUser.id, userId);
    const followBtn = document.createElement("button");
    followBtn.className   = `p-follow-btn${following ? " unfollow" : ""}`;
    followBtn.textContent = following ? "Following" : "Follow";
    followBtn.addEventListener("click", () => {
      const now = toggleFollow(currentUser.id, userId);
      followBtn.textContent = now ? "Following" : "Follow";
      followBtn.classList.toggle("unfollow", now);
      document.getElementById("p-followers").textContent = fmtNum(findUserById(userId).followersCount || 0);
      if (now) { createNotif("follow", currentUser.id, userId, null, `${currentUser.name} followed you`); refreshBadge(); toast(`Following @${user.username}`, "ok"); }
      else { toast(`Unfollowed @${user.username}`, "msg"); }
    });
    actionsEl.appendChild(followBtn);
  }

  const coverArea  = document.getElementById("profile-cover");
  const avatarWrap = document.getElementById("avatar-wrap");
  coverArea.style.cursor  = isMe ? "pointer" : "default";
  avatarWrap.style.cursor = isMe ? "pointer" : "default";
  coverArea.onclick  = isMe ? () => document.getElementById("cover-input").click()  : null;
  avatarWrap.onclick = isMe ? () => document.getElementById("avatar-input").click() : null;

  loadProfileTab("posts");
};

const loadProfileTab = (tab) => {
  document.querySelectorAll(".ptab").forEach(btn => btn.classList.toggle("active", btn.dataset.tab === tab));
  const area = document.getElementById("profile-content");
  area.innerHTML = "";

  if (tab === "media") {
    const imgs = postsByUser(profileId).flatMap(p => p.images || []);
    if (imgs.length === 0) { area.innerHTML = emptyBox("fa-regular fa-image", "No media yet"); return; }
    const grid = document.createElement("div");
    grid.className = "media-grid";
    imgs.forEach(src => {
      const cell = document.createElement("div");
      cell.className = "media-cell";
      cell.innerHTML = `<img src="${src}" alt="">`;
      cell.addEventListener("click", () => openViewer(src));
      grid.appendChild(cell);
    });
    area.appendChild(grid);
    return;
  }

  let posts;
  if (tab === "posts") {
    const mine     = postsByUser(profileId);
    const reposts  = repostedPosts(profileId);
    const combined = [...mine, ...reposts];
    const unique   = Array.from(new Map(combined.map(p => [p.id, p])).values());
    posts = unique.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  } else {
    posts = likedPosts(profileId);
  }

  if (posts.length === 0) { area.innerHTML = emptyBox("fa-regular fa-newspaper", "No posts yet"); return; }
  posts.forEach(p => { const card = buildCard(p); if (card) area.appendChild(card); });
};

const openEditProfile = () => {
  const user = freshUser();
  openModal("Edit Profile", `
    <label class="m-label">Display name</label>
    <input type="text" class="m-input" id="ep-name" value="${user.name}" maxlength="50">
    <label class="m-label">Username</label>
    <input type="text" class="m-input" id="ep-username" value="${user.username}" maxlength="20">
    <label class="m-label">Bio</label>
    <textarea class="m-input" id="ep-bio" rows="3" maxlength="160" placeholder="Tell people about yourself">${user.bio || ""}</textarea>
    <label class="m-label">Location</label>
    <input type="text" class="m-input" id="ep-location" value="${user.location || ""}" maxlength="50" placeholder="City, Country">
    <label class="m-label">Website</label>
    <input type="text" class="m-input" id="ep-website" value="${user.website || ""}" placeholder="https://...">
    <button class="m-save-btn" id="save-profile-btn">Save changes</button>`);

  document.getElementById("ep-username").addEventListener("input", function () {
    this.value = this.value.toLowerCase().replace(/[^a-z0-9_]/g, "");
  });

  document.getElementById("save-profile-btn").addEventListener("click", () => {
    const name     = document.getElementById("ep-name").value.trim();
    const username = document.getElementById("ep-username").value.trim();
    const bio      = document.getElementById("ep-bio").value.trim();
    const location = document.getElementById("ep-location").value.trim();
    const website  = document.getElementById("ep-website").value.trim();
    if (!name || !username) { toast("Name and username are required", "err"); return; }
    const taken = findUserByUsername(username);
    if (taken && taken.id !== currentUser.id) { toast("Username already taken", "err"); return; }
    updateUser(currentUser.id, { name, username, bio, location, website });
    currentUser = freshUser();
    closeModal();
    toast("Profile saved!", "ok");
    loadProfile(currentUser.id);
    refreshSidebar();
  });
};

const setupPhotoUploads = () => {
  document.getElementById("avatar-input").addEventListener("change", function () {
    const file = this.files[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { toast("Avatar must be under 2MB", "err"); return; }
    const reader = new FileReader();
    reader.onload = (e) => { updateUser(currentUser.id, { avatar: e.target.result }); currentUser = freshUser(); loadProfile(currentUser.id); refreshSidebar(); toast("Avatar updated!", "ok"); };
    reader.readAsDataURL(file);
  });

  document.getElementById("cover-input").addEventListener("change", function () {
    const file = this.files[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) { toast("Cover must be under 3MB", "err"); return; }
    const reader = new FileReader();
    reader.onload = (e) => { updateUser(currentUser.id, { cover: e.target.result }); currentUser = freshUser(); document.getElementById("cover-bg").style.backgroundImage = `url(${e.target.result})`; toast("Cover updated!", "ok"); };
    reader.readAsDataURL(file);
  });
};


// RIGHT PANEL 

const loadRightPanel = () => { refreshStats(); loadRightTrending(); loadRightSuggestions(); };
const refreshRightPanel = loadRightPanel;

const loadRightTrending = () => {
  const area = document.getElementById("widget-trending");
  if (!area) return;
  const tags = trendingTags();
  area.innerHTML = "";
  if (tags.length === 0) { area.innerHTML = '<div class="muted-note" style="padding:12px 16px">No trending topics yet.</div>'; return; }
  tags.slice(0, 5).forEach(({ tag, count }) => {
    const row = document.createElement("div");
    row.className = "rtag-row";
    row.innerHTML = `<span class="rtag-name">#${tag}</span><span class="rtag-count">${fmtNum(count)}</span>`;
    row.addEventListener("click", () => { goTo("explore-page"); setTimeout(() => runSearch("#" + tag), 100); });
    area.appendChild(row);
  });
};

const loadRightSuggestions = () => {
  const area = document.getElementById("widget-suggestions");
  if (!area) return;
  const users = getSuggested(currentUser.id, 4);
  area.innerHTML = "";
  if (users.length === 0) { area.innerHTML = '<div class="muted-note" style="padding:12px 16px">No suggestions yet.</div>'; return; }
  users.forEach(user => {
    const row     = document.createElement("div");
    row.className = "rsug-row";
    const info    = document.createElement("div");
    info.className = "rsug-info";
    info.innerHTML = `<div class="rsug-name">${user.name}</div><div class="rsug-handle">@${user.username}</div>`;
    const following = isFollowing(currentUser.id, user.id);
    const btn = document.createElement("button");
    btn.className   = `follow-btn${following ? " following" : ""}`;
    btn.textContent = following ? "Following" : "Follow";
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const now = toggleFollow(currentUser.id, user.id);
      btn.textContent = now ? "Following" : "Follow";
      btn.classList.toggle("following", now);
      if (now) { createNotif("follow", currentUser.id, user.id, null, `${currentUser.name} followed you`); toast(`Following @${user.username}`, "ok"); }
      else { toast(`Unfollowed @${user.username}`, "msg"); }
      refreshStats();
    });

    // clicking the row (not the follow btn) goes to that user's profile
    row.addEventListener("click", (e) => {
      if (e.target.closest(".follow-btn")) return;
      openUserProfile(user.id);
    });

    row.appendChild(makeAvatar(user, "sm-avatar"));
    row.appendChild(info);
    row.appendChild(btn);
    area.appendChild(row);
  });
};


// SAVED PAGE 

const loadSaved = () => {
  const area  = document.getElementById("saved-list");
  const posts = bookmarks(currentUser.id);
  area.innerHTML = "";
  if (posts.length === 0) { area.innerHTML = emptyBox("fa-regular fa-bookmark", "Nothing saved yet", "Tap the bookmark on any post to save it here."); return; }
  posts.forEach(p => { const card = buildCard(p); if (card) area.appendChild(card); });
};


//  APP STARTUP

const startApp = () => {
  document.getElementById("login-page").classList.add("hidden");
  document.getElementById("register-page").classList.add("hidden");
  document.getElementById("app").classList.remove("hidden");

  currentUser = freshUser();
  feedMode = "foryou";
  refreshSidebar();
  refreshBadge();
  refreshStats();

  // Theme
  if (localStorage.getItem(KEY.theme) === "dark") {
    document.body.classList.add("dark");
    document.querySelector("#theme-btn i").className = "fa-solid fa-sun";
  }

  setupComposer();
  setupPhotoUploads();

  // Nav
  document.querySelectorAll(".nav-btn, .bnav-btn").forEach(btn =>
    btn.addEventListener("click", () => goTo(btn.dataset.page))
  );

  document.querySelector(".topbar-logo").addEventListener("click", () => goTo("home-page"));
  document.getElementById("topbar-avatar").addEventListener("click", () => goTo("profile-page"));

  // Sidebar toggle (mobile only)
  document.getElementById("menu-btn").addEventListener("click", () => {
    document.getElementById("sidebar").classList.toggle("open");
    document.getElementById("sidebar-dim").classList.toggle("hidden");
  });
  document.getElementById("sidebar-dim").addEventListener("click", () => {
    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("sidebar-dim").classList.add("hidden");
  });

  // Theme toggle
  document.getElementById("theme-btn").addEventListener("click", () => {
    const isDark = document.body.classList.toggle("dark");
    document.querySelector("#theme-btn i").className = isDark ? "fa-solid fa-sun" : "fa-solid fa-moon";
    localStorage.setItem(KEY.theme, isDark ? "dark" : "light");
    toast(isDark ? "Dark mode on" : "Light mode on", "msg");
  });

  // Logout
  document.getElementById("logout-btn").addEventListener("click", () => {
    stopChatPoll();
    clearSession();
    currentUser = null;
    document.getElementById("app").classList.add("hidden");
    document.getElementById("login-page").classList.remove("hidden");
    document.getElementById("login-email").value = "";
    document.getElementById("login-pass").value  = "";
    toast("Logged out", "msg");
  });

  // Feed tabs
  document.getElementById("tab-foryou").addEventListener("click", () => {
    feedMode = "foryou";
    document.getElementById("tab-foryou").classList.add("active");
    document.getElementById("tab-following").classList.remove("active");
    renderFeed();
  });
  document.getElementById("tab-following").addEventListener("click", () => {
    feedMode = "following";
    document.getElementById("tab-following").classList.add("active");
    document.getElementById("tab-foryou").classList.remove("active");
    renderFeed();
  });

  document.getElementById("load-more").addEventListener("click", () => { feedPage++; renderFeed(); });

  // Search bars
  let topSearchTimer, exploreTimer;
  document.getElementById("topbar-search-input").addEventListener("input", function () {
    clearTimeout(topSearchTimer);
    const q = this.value.trim();
    topSearchTimer = setTimeout(() => { if (q) { goTo("explore-page"); setTimeout(() => runSearch(q), 100); } }, 400);
  });
  document.getElementById("explore-input").addEventListener("input", function () {
    clearTimeout(exploreTimer);
    const q = this.value.trim();
    exploreTimer = setTimeout(() => {
      if (q) { runSearch(q); }
      else {
        document.getElementById("explore-default-view").classList.remove("hidden");
        document.getElementById("explore-results-view").classList.add("hidden");
      }
    }, 300);
  });

  // Notifications
  document.getElementById("read-all-btn").addEventListener("click", () => { markAllRead(currentUser.id); loadNotifications(); toast("All marked as read", "msg"); });

  // Messages
  document.getElementById("new-msg-btn").addEventListener("click", openNewMsg);
  document.getElementById("no-chat-btn").addEventListener("click", openNewMsg);
  document.getElementById("send-btn").addEventListener("click", sendChatMsg);
  document.getElementById("chat-input").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendChatMsg(); } });
  document.getElementById("chat-input").addEventListener("input", function () {
    this.style.height = "auto";
    this.style.height = Math.min(this.scrollHeight, 100) + "px";
  });
  document.getElementById("back-btn").addEventListener("click", backToInbox);
  document.getElementById("inbox-search").addEventListener("input", function () {
    const q = this.value.toLowerCase();
    document.querySelectorAll(".convo-item").forEach(row => {
      row.style.display = row.querySelector(".convo-name").textContent.toLowerCase().includes(q) ? "" : "none";
    });
  });

  // Profile tabs
  document.querySelectorAll(".ptab").forEach(btn =>
    btn.addEventListener("click", () => loadProfileTab(btn.dataset.tab))
  );

  // Modal
  document.getElementById("modal-close").addEventListener("click", closeModal);
  document.getElementById("modal-overlay").addEventListener("click", (e) => { if (e.target === document.getElementById("modal-overlay")) closeModal(); });

  // Image viewer
  document.getElementById("close-viewer").addEventListener("click", () => document.getElementById("img-viewer").classList.add("hidden"));
  document.getElementById("img-viewer").addEventListener("click", function (e) { if (e.target === this) this.classList.add("hidden"); });

  // Hashtag clicks
  document.addEventListener("click", (e) => {
    const tag = e.target.dataset.tag;
    if (e.target.classList.contains("hashtag") && tag) { goTo("explore-page"); setTimeout(() => runSearch("#" + tag), 100); }
  });

  goTo("home-page");
};


// ENTRY POINT 

window.addEventListener("load", () => {
  setupLogin();
  setupRegister();

  runLoader(() => {
    const session = loadSession();
    if (session) { currentUser = session; startApp(); }
    else { document.getElementById("login-page").classList.remove("hidden"); }
  });
});