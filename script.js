// ========================================
// CHAT WITH YOU - COMPLETE JAVASCRIPT
// PART 1 / 4
// ========================================

// SUPABASE CONNECTION
const SUPABASE_URL =
  "https://rbktxtuqoxpypxikcdet.supabase.co";

const SUPABASE_KEY =
  "sb_publishable_qkUtjcjyy7CWCO25PcehQw_2t8r5gJr";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

// ========================================
// APP STATE
// ========================================

let currentUser = null;
let currentFriend = null;
let authMode = "login";

let messageChannel = null;
let messageEventsChannel = null;
let typingChannel = null;
let presenceChannel = null;
let statusChannel = null;

let typingTimer = null;
let remoteTypingTimer = null;
let heartbeatTimer = null;
let statusRefreshTimer = null;

let isTyping = false;

// ========================================
// HTML ELEMENTS
// ========================================

const loginScreen = document.getElementById("loginScreen");
const homeScreen = document.getElementById("homeScreen");

const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");

const authBtn = document.getElementById("authBtn");
const signupLink = document.getElementById("signupLink");
const forgotBtn = document.getElementById("forgotBtn");

const brandHeader = document.getElementById("brandHeader");
const footerText = document.getElementById("footerText");

const chatsPanel = document.getElementById("chatsPanel");
const logoutBtn = document.getElementById("logoutBtn");
const profileBtn = document.getElementById("profileBtn");

// ========================================
// HELPER FUNCTIONS
// ========================================

function notify(message) {
  alert(message);
}

function formatTime(date) {
  return new Date(date).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true
  });
}

function escapeText(value) {
  const div = document.createElement("div");
  div.textContent = value ?? "";
  return div.innerHTML;
}

function showHome() {
  loginScreen.classList.add("hidden");
  homeScreen.classList.remove("hidden");
  brandHeader.classList.add("hidden");
  footerText.classList.add("hidden");
}

function showLogin() {
  loginScreen.classList.remove("hidden");
  homeScreen.classList.add("hidden");
  brandHeader.classList.remove("hidden");
  footerText.classList.remove("hidden");
}

// ========================================
// LOGIN / SIGNUP SWITCH
// ========================================

signupLink.addEventListener("click", event => {
  event.preventDefault();

  authMode = authMode === "login" ? "signup" : "login";

  if (authMode === "signup") {
    document.getElementById("authTitle").textContent =
      "Create Account";

    document.getElementById("authDescription").textContent =
      "Join Chat With You.";

    authBtn.textContent = "Create Account";
    signupLink.textContent = "Login";

    document.getElementById("switchAuth").firstChild.textContent =
      "Already registered? ";
  } else {
    document.getElementById("authTitle").textContent =
      "Welcome Back";

    document.getElementById("authDescription").textContent =
      "Your private world starts here.";

    authBtn.textContent = "Login";
    signupLink.textContent = "Create Account";

    document.getElementById("switchAuth").firstChild.textContent =
      "New here? ";
  }
});

// ========================================
// LOGIN / CREATE ACCOUNT
// ========================================

authBtn.addEventListener("click", async () => {
  const email = emailInput.value.trim();
  const password = passwordInput.value;

  if (!email || !password) {
    notify("Enter email and password.");
    return;
  }

  if (password.length < 6) {
    notify("Password must contain at least 6 characters.");
    return;
  }

  authBtn.disabled = true;

  try {
    if (authMode === "signup") {
      const { data, error } =
        await supabaseClient.auth.signUp({
          email,
          password
        });

      if (error) throw error;

      if (data.session) {
        currentUser = data.user;
        await startApp();
      } else {
        notify("Account created. Please login.");
      }
    } else {
      const { data, error } =
        await supabaseClient.auth.signInWithPassword({
          email,
          password
        });

      if (error) throw error;

      currentUser = data.user;
      await startApp();
    }
  } catch (error) {
    notify(error.message || "Login failed.");
  } finally {
    authBtn.disabled = false;
  }
});

// ========================================
// FORGOT PASSWORD
// ========================================

forgotBtn.addEventListener("click", async event => {
  event.preventDefault();

  const email = emailInput.value.trim();

  if (!email) {
    notify("Enter your email address first.");
    return;
  }

  try {
    const { error } =
      await supabaseClient.auth.resetPasswordForEmail(email);

    if (error) throw error;

    notify("Password reset email sent.");
  } catch (error) {
    notify(error.message);
  }
});

// ========================================
// CREATE / UPDATE PROFILE
// ========================================

async function ensureProfile() {
  if (!currentUser) return;

  const username = currentUser.email
    ? currentUser.email.split("@")[0]
    : "User";

  const { error } = await supabaseClient
    .from("profiles")
    .upsert({
      user_id: currentUser.id,
      username
    }, {
      onConflict: "user_id",
      ignoreDuplicates: true
    });

  if (error) {
    console.error("Profile error:", error.message);
  }
}

// ========================================
// ONLINE STATUS
// ========================================

async function setOnline(status) {
  if (!currentUser) return;

  const { error } = await supabaseClient
    .from("profiles")
    .update({
      is_online: status,
      last_seen: new Date().toISOString()
    })
    .eq("user_id", currentUser.id);

  if (error) {
    console.error("Online status error:", error.message);
  }
}

// ========================================
// HEARTBEAT
// ========================================

function startHeartbeat() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
  }

  setOnline(true);

  heartbeatTimer = setInterval(() => {
    if (
      currentUser &&
      document.visibilityState === "visible"
    ) {
      setOnline(true);
    }
  }, 30000);
}

function stopHeartbeat() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }

  setOnline(false);
}

// ========================================
// START APP
// ========================================

async function startApp() {
  if (!currentUser) return;

  showHome();

  await ensureProfile();

  startHeartbeat();

  profileBtn.textContent =
    (currentUser.email || "CY")
      .charAt(0)
      .toUpperCase();

  await loadChats();

  startRealtime();
  startPresence();

  await loadStatuses();

  if (statusRefreshTimer) {
    clearInterval(statusRefreshTimer);
  }

  statusRefreshTimer = setInterval(() => {
    if (currentUser) {
      loadStatuses();
    }
  }, 30000);
}

// ========================================
// SEARCH FRIEND
// ========================================

async function searchFriend() {
  if (!currentUser) return;

  const email = prompt(
    "Enter friend's registered email:"
  );

  if (!email || !email.trim()) return;

  try {
    const { data, error } = await supabaseClient.rpc(
      "search_friend",
      {
        p_email: email.trim()
      }
    );

    if (error) throw error;

    if (!data || data.length === 0) {
      notify("Friend not found.");
      return;
    }

    if (data[0].user_id === currentUser.id) {
      notify("You cannot chat with yourself.");
      return;
    }

    openChat(data[0]);

  } catch (error) {
    notify("Friend search failed: " + error.message);
  }
}

// ========================================
// FRIEND ONLINE / LAST SEEN
// ========================================

async function showFriendStatus() {
  if (!currentFriend) return;

  const element = document.getElementById("friendStatus");
  if (!element) return;

  const { data, error } = await supabaseClient
    .from("profiles")
    .select("is_online, last_seen")
    .eq("user_id", currentFriend.user_id)
    .maybeSingle();

  if (error || !data) {
    element.textContent = "Status unavailable";
    return;
  }

  element.textContent = data.is_online
    ? "Online"
    : data.last_seen
      ? "Last seen " + formatTime(data.last_seen)
      : "Offline";
}

// ========================================
// REALTIME PRESENCE
// ========================================

function startPresence() {
  if (!currentUser) return;

  if (presenceChannel) {
    supabaseClient.removeChannel(presenceChannel);
    presenceChannel = null;
  }

  presenceChannel = supabaseClient.channel(
    "online-users",
    {
      config: {
        presence: {
          key: currentUser.id
        }
      }
    }
  );

  presenceChannel.subscribe(async status => {
    if (status === "SUBSCRIBED") {
      await presenceChannel.track({
        user_id: currentUser.id
      });
    }
  });
}

// OPEN FRIEND CHAT - WITH PROFILE DP
// ========================================

function openChat(friend) {
  if (!friend || !friend.user_id) {
    notify("Friend details not found");
    return;
  }

  currentFriend = friend;

  chatsPanel.innerHTML = `
    <div id="chatArea">

      <div class="chat-top">
        <button id="backToChats">←</button>

        <img
          id="friendAvatar"
          class="chat-friend-avatar"
          src="${escapeText(friend.avatar_url || '')}"
          alt="DP"
        >

        <div class="chat-friend-details">
          <h3 id="friendName">
            ${escapeText(friend.username || "Friend")}
          </h3>

          <small id="friendAbout"></small>
          <small id="friendStatus">Checking...</small>
        </div>
      </div>

      <div id="typingIndicator"></div>

      <div id="messageList"></div>

      <div class="message-compose">
        <label for="photoInput" class="photo-button">📷</label>
        <input id="photoInput" type="file" accept="image/*" hidden>

        <input
          id="messageInput"
          type="text"
          placeholder="Type a message..."
          autocomplete="off"
        >

        <button id="sendMessageBtn">Send</button>
      </div>

    </div>

    <div id="friendPhotoViewer"
      style="display:none;position:fixed;inset:0;background:#000;z-index:9999;align-items:center;justify-content:center;">

      <button id="closeFriendPhoto"
        style="position:absolute;top:20px;right:20px;color:white;background:#333;border:0;padding:12px;border-radius:50%;">
        ✕
      </button>

      <img id="largeFriendPhoto"
        style="max-width:95%;max-height:85%;object-fit:contain;">
    </div>
  `;

  document.getElementById("backToChats")
    .addEventListener("click", closeChat);

  document.getElementById("friendAvatar")
    .addEventListener("click", () => {
      const photo = document.getElementById("friendAvatar").src;
      if (!photo) return;

      document.getElementById("largeFriendPhoto").src = photo;
      document.getElementById("friendPhotoViewer").style.display = "flex";
    });

  document.getElementById("closeFriendPhoto")
    .addEventListener("click", () => {
      document.getElementById("friendPhotoViewer").style.display = "none";
    });

  document.getElementById("sendMessageBtn")
    .addEventListener("click", sendMessage);

  document.getElementById("messageInput")
    .addEventListener("keydown", event => {
      if (event.key === "Enter") sendMessage();
    });

  document.getElementById("photoInput")
    .addEventListener("change", event => {
      if (event.target.files[0]) {
        uploadPhoto(event.target.files[0]);
      }
    });

  subscribeChat();
  subscribeTyping();
  showFriendStatus();
  loadMessages();
  loadFriendProfile(friend.user_id);
}


// ========================================
// LOAD FRIEND PROFILE
// ========================================

async function loadFriendProfile(friendId) {
  try {
    const { data, error } = await supabaseClient
      .from("profiles")
      .select("username, about, avatar_url")
      .eq("user_id", friendId)
      .maybeSingle();

    if (error) throw error;

    if (data) {
      const avatar = document.getElementById("friendAvatar");
      const name = document.getElementById("friendName");
      const about = document.getElementById("friendAbout");

      if (avatar && data.avatar_url) {
        avatar.src = data.avatar_url;
      }

      if (name) {
        name.textContent = data.username || "Friend";
      }

      if (about) {
        about.textContent = data.about || "";
      }
    }
  } catch (error) {
    console.error("Friend profile error:", error);
  }
}

// ========================================
// CLOSE CHAT
// ========================================

function closeChat() {
  currentFriend = null;

  if (messageChannel) {
    supabaseClient.removeChannel(messageChannel);
    messageChannel = null;
  }

  if (typingChannel) {
    supabaseClient.removeChannel(typingChannel);
    typingChannel = null;
  }

  clearTimeout(remoteTypingTimer);
  stopTyping();

  loadChats();
}

// ========================================
// SEND TEXT MESSAGE
// ========================================

async function sendMessage() {
  if (!currentUser || !currentFriend) return;

  const input = document.getElementById("messageInput");
  if (!input) return;

  const messageText = input.value.trim();
  if (!messageText) return;

  const friendId = currentFriend.user_id;
  const replyId = replyingTo?.id || null;

  input.value = "";

  const { error } = await supabaseClient
    .from("messages")
    .insert({
      sender_id: currentUser.id,
      receiver_id: friendId,
      message_text: messageText,
      message_type: "text",
      reply_to: replyId
    });

  if (error) {
    notify("Message failed: " + error.message);
    input.value = messageText;
    return;
  }

  replyingTo = null;

  document.getElementById("replyPreview")?.remove();

  stopTyping();
  await loadMessages();
}

// ========================================
// UPLOAD PHOTO MESSAGE
// ========================================

async function uploadPhoto(file) {
  if (!currentUser || !currentFriend || !file) return;

  if (!file.type.startsWith("image/")) {
    notify("Please select an image.");
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    notify("Photo must be below 5 MB.");
    return;
  }

  try {
    const friendId = currentFriend.user_id;

    const fileName =
      Date.now() + "-" + crypto.randomUUID();

    const filePath =
      `${currentUser.id}/${friendId}/${fileName}`;

    notify("Uploading photo...");

    const { error: uploadError } =
      await supabaseClient.storage
        .from("chat-photos")
        .upload(filePath, file, {
          contentType: file.type,
          upsert: false
        });

    if (uploadError) throw uploadError;

    const { error: messageError } =
      await supabaseClient
        .from("messages")
        .insert({
          sender_id: currentUser.id,
          receiver_id: friendId,
          message_text: "📷 Photo",
          message_type: "image",
          image_path: filePath
        });

    if (messageError) {
      await supabaseClient.storage
        .from("chat-photos")
        .remove([filePath]);

      throw messageError;
    }

    await loadMessages();
    notify("Photo sent successfully!");

  } catch (error) {
    console.error("Photo upload error:", error);
    notify(error.message || "Photo upload failed.");
  }
}

// ========================================
// ========================================
// CHAT WITH YOU - COMPLETE JAVASCRIPT
// PART 2 / 4
// ========================================

// ========================================
// MESSAGE REACTIONS
// ========================================

const reactionEmojis = ["❤️", "😂", "👍", "😮", "😢", "🔥"];

async function saveMessageReaction(messageId, emoji) {
  if (!currentUser || !messageId) return;

  try {
    // Remove previous reaction by this user
    const { error: deleteError } = await supabaseClient
      .from("message_reactions")
      .delete()
      .eq("message_id", messageId)
      .eq("user_id", currentUser.id);

    if (deleteError) throw deleteError;

    // Save selected reaction
    const { error: insertError } = await supabaseClient
      .from("message_reactions")
      .insert({
        message_id: messageId,
        user_id: currentUser.id,
        reaction: emoji
      });

    if (insertError) throw insertError;

    await loadMessages();

  } catch (error) {
    console.error("Reaction error:", error.message);
    notify("Reaction error: " + error.message);
  }
}

// ========================================
// LOAD MESSAGE REACTIONS
// ========================================

async function loadMessageReactions(messageId, container) {
  const { data, error } = await supabaseClient
    .from("message_reactions")
    .select("user_id, reaction")
    .eq("message_id", messageId);

  if (error) {
    console.error("Load reactions error:", error.message);
    return;
  }

  if (!data || data.length === 0) return;

  const reactionBar = document.createElement("div");
  reactionBar.className = "reaction-bar";

  data.forEach(item => {
    const emoji = document.createElement("span");
    emoji.className = "reaction-emoji";
    emoji.textContent = item.reaction;

    if (item.user_id === currentUser.id) {
      emoji.title = "Your reaction";
    }

    reactionBar.appendChild(emoji);
  });

  container.appendChild(reactionBar);
}

// ========================================
// SHOW REACTION PICKER
// ========================================

// ========================================
// REPLY TO MESSAGE
// ========================================

let replyingTo = null;

function showReactionPicker(messageId, bubble) {
  document.querySelectorAll(".reaction-picker")
    .forEach(picker => picker.remove());

  const picker = document.createElement("div");
  picker.className = "reaction-picker";

  reactionEmojis.forEach(emoji => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = emoji;

    button.addEventListener("click", async () => {
      picker.remove();
      await saveMessageReaction(messageId, emoji);
    });

    picker.appendChild(button);
  });

  // REPLY BUTTON
  const replyButton = document.createElement("button");
  replyButton.type = "button";
  replyButton.textContent = "↩️ Reply";
  replyButton.style.fontSize = "14px";

  replyButton.addEventListener("click", () => {
    const messageText =
      bubble.querySelector(".message-text")?.textContent || "Photo";

    replyingTo = {
      id: messageId,
      text: messageText
    };

    let preview = document.getElementById("replyPreview");

    if (!preview) {
      preview = document.createElement("div");
      preview.id = "replyPreview";

      const compose = document.querySelector(".message-compose");
      compose.parentNode.insertBefore(preview, compose);
    }

    preview.innerHTML = "";

    const info = document.createElement("span");
    info.textContent = "Replying to: " + messageText;

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "✕";

    cancel.addEventListener("click", () => {
      replyingTo = null;
      preview.remove();
    });

    preview.append(info, cancel);
    picker.remove();

    document.getElementById("messageInput")?.focus();
  });

  picker.appendChild(replyButton);
  bubble.appendChild(picker);
}

// ========================================
// LOAD MESSAGES - TEXT + PHOTO
// ========================================

async function loadMessages() {
  if (!currentUser || !currentFriend) return;

  const friendId = currentFriend.user_id;

  const { data, error } = await supabaseClient
    .from("messages")
    .select("*")
    .or(
      `and(sender_id.eq.${currentUser.id},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${currentUser.id})`
    )
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Messages error:", error.message);
    return;
  }

  const list = document.getElementById("messageList");
  if (!list) return;

  list.innerHTML = "";

  for (const message of (data || [])) {
    const isMine = message.sender_id === currentUser.id;

    const bubble = document.createElement("div");

    bubble.className = isMine
      ? "sent-message"
      : "received-message";

    // PHOTO MESSAGE
    if (
      message.message_type === "image" &&
      message.image_path
    ) {
      const { data: imageData, error: imageError } =
        await supabaseClient.storage
          .from("chat-photos")
          .createSignedUrl(message.image_path, 3600);

      if (!imageError && imageData?.signedUrl) {
        const img = document.createElement("img");

        img.src = imageData.signedUrl;
        img.alt = "Shared photo";

        img.style.width = "220px";
        img.style.maxWidth = "100%";
        img.style.maxHeight = "280px";
        img.style.objectFit = "cover";
        img.style.borderRadius = "12px";
        img.style.display = "block";
        img.style.cursor = "pointer";

        img.addEventListener("click", () => {
          openPhotoViewer(imageData.signedUrl);
        });

        bubble.appendChild(img);
      } else {
        const unavailable = document.createElement("div");
        unavailable.textContent = "Photo unavailable";
        bubble.appendChild(unavailable);
      }
    }

    // TEXT MESSAGE
    else {
      const text = document.createElement("div");

      text.className = "message-text";
      text.textContent = message.message_text || "";

      bubble.appendChild(text);
    }

    // MESSAGE TIME + TICKS
    const time = document.createElement("small");

    time.className = "message-time";

    time.textContent = isMine
      ? formatTime(message.created_at) +
        (message.is_read ? " ✓✓" : " ✓")
      : formatTime(message.created_at);

    bubble.appendChild(time);
    
    // LONG PRESS TO REACT
    let pressTimer;
    let ignoreNextClick = false;

    bubble.addEventListener("touchstart", () => {
      pressTimer = setTimeout(() => {
        ignoreNextClick = true;
        showReactionPicker(message.id, bubble);

        setTimeout(() => {
          ignoreNextClick = false;
        }, 1000);
      }, 500);
    }, { passive: true });

    bubble.addEventListener("touchend", () => {
      clearTimeout(pressTimer);
    });

    bubble.addEventListener("touchmove", () => {
      clearTimeout(pressTimer);
    });

    bubble.addEventListener("contextmenu", event => {
      event.preventDefault();
      showReactionPicker(message.id, bubble);
    });

    bubble.addEventListener("click", event => {
      if (ignoreNextClick) {
        event.preventDefault();
        event.stopPropagation();
      }
    }, true);

    // SHOW SAVED REACTIONS
    await loadMessageReactions(message.id, bubble);

    list.appendChild(bubble);

  }

  list.scrollTop = list.scrollHeight;

  await markMessagesRead();
}

// ========================================
// PHOTO FULL VIEWER
// ========================================

function openPhotoViewer(photoUrl) {
  const viewer = document.createElement("div");

  viewer.style.cssText = `
    position:fixed;
    inset:0;
    background:rgba(0,0,0,.96);
    z-index:99999;
    display:flex;
    flex-direction:column;
    align-items:center;
    justify-content:center;
    padding:15px;
  `;

  const fullImage = document.createElement("img");

  fullImage.src = photoUrl;
  fullImage.alt = "Shared photo";

  fullImage.style.cssText = `
    max-width:100%;
    max-height:75%;
    object-fit:contain;
    border-radius:10px;
  `;

  const download = document.createElement("a");

  download.href = photoUrl;
  download.download = "Chat-With-You-Photo.jpg";
  download.textContent = "⬇ Save Photo";

  download.style.cssText = `
    color:white;
    background:#9333ea;
    padding:12px 25px;
    border-radius:10px;
    margin-top:20px;
    text-decoration:none;
  `;

  const close = document.createElement("button");

  close.textContent = "✕ Close";

  close.style.cssText = `
    margin-top:15px;
    padding:10px 20px;
    border:0;
    border-radius:9px;
    background:#302342;
    color:white;
  `;

  close.addEventListener("click", () => viewer.remove());

  viewer.addEventListener("click", event => {
    if (event.target === viewer) {
      viewer.remove();
    }
  });

  viewer.append(fullImage, download, close);

  document.body.appendChild(viewer);
}

// ========================================
// MARK MESSAGES AS READ
// ========================================

async function markMessagesRead() {
  if (!currentUser || !currentFriend) return;

  const { error } = await supabaseClient
    .from("messages")
    .update({
      is_read: true
    })
    .eq("sender_id", currentFriend.user_id)
    .eq("receiver_id", currentUser.id)
    .eq("is_read", false);

  if (error) {
    console.error("Read receipt error:", error.message);
  }
}

// ========================================
// CHAT REALTIME
// ========================================

function subscribeChat() {
  if (messageChannel) {
    supabaseClient.removeChannel(messageChannel);
    messageChannel = null;
  }

  if (!currentFriend || !currentUser) return;

  const friendId = currentFriend.user_id;

  messageChannel = supabaseClient
    .channel(
      "chat-" +
      [currentUser.id, friendId].sort().join("-")
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "messages"
      },
      () => {
        if (
          currentFriend &&
          currentFriend.user_id === friendId
        ) {
          loadMessages();
        }
      }
    )
    .subscribe();
}

// ========================================
// ALL MESSAGE EVENTS
// ========================================

function startRealtime() {
  if (!currentUser) return;

  if (messageEventsChannel) {
    supabaseClient.removeChannel(messageEventsChannel);
    messageEventsChannel = null;
  }

  messageEventsChannel = supabaseClient
    .channel("message-events-" + currentUser.id)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "messages"
      },
      async payload => {
        const msg = payload.new || payload.old;

        if (!msg) return;

        if (
          msg.sender_id === currentUser.id ||
          msg.receiver_id === currentUser.id
        ) {
          await loadChats();
        }
      }
    )
    .subscribe();
}

// ========================================
// TYPING INDICATOR - RECEIVE
// ========================================

function subscribeTyping() {
  if (typingChannel) {
    supabaseClient.removeChannel(typingChannel);
    typingChannel = null;
  }

  if (!currentFriend || !currentUser) return;

  const friendId = currentFriend.user_id;

  typingChannel = supabaseClient
    .channel(
      "typing-" +
      [currentUser.id, friendId].sort().join("-")
    )
    .on(
      "broadcast",
      {
        event: "typing"
      },
      ({ payload }) => {
        if (
          !currentFriend ||
          currentFriend.user_id !== friendId
        ) return;

        if (payload.user_id !== friendId) return;

        const indicator =
          document.getElementById("typingIndicator");

        if (!indicator) return;

        indicator.textContent = "Typing...";

        clearTimeout(remoteTypingTimer);

        remoteTypingTimer = setTimeout(() => {
          indicator.textContent = "";
        }, 2000);
      }
    )
    .subscribe();
}

// ========================================
// TYPING INDICATOR - SEND
// ========================================

function sendTyping() {
  if (
    !typingChannel ||
    !currentFriend ||
    !currentUser ||
    isTyping
  ) return;

  isTyping = true;

  typingChannel.send({
    type: "broadcast",
    event: "typing",
    payload: {
      user_id: currentUser.id
    }
  });

  clearTimeout(typingTimer);

  typingTimer = setTimeout(() => {
    isTyping = false;
  }, 1500);
}

function stopTyping() {
  isTyping = false;

  clearTimeout(typingTimer);
  clearTimeout(remoteTypingTimer);
}

// ========================================
// LOAD CHAT LIST - MULTIPLE FRIENDS
// ========================================

async function loadChats() {
  if (!currentUser || currentFriend) return;

  const { data, error } = await supabaseClient
    .from("messages")
    .select("sender_id, receiver_id, created_at, message_text")
    .or(
      `sender_id.eq.${currentUser.id},receiver_id.eq.${currentUser.id}`
    )
    .order("created_at", {
      ascending: false
    });

  if (error) {
    console.error("Chat list error:", error.message);
    return;
  }

  const friendIds = [];

  (data || []).forEach(message => {
    const id =
      message.sender_id === currentUser.id
        ? message.receiver_id
        : message.sender_id;

    if (
      id &&
      id !== currentUser.id &&
      !friendIds.includes(id)
    ) {
      friendIds.push(id);
    }
  });

  chatsPanel.innerHTML = `
    <h2>Chats</h2>

    <p class="description">
      Your conversations appear here.
    </p>

    <button id="newChatBtn">
      Start New Chat
    </button>

    <div id="friendList"></div>
  `;

  document.getElementById("newChatBtn")
    .addEventListener("click", searchFriend);

  const friendList =
    document.getElementById("friendList");

  if (friendIds.length === 0) {
    friendList.innerHTML = `
      <div class="empty-state">
        <h3>No chats yet</h3>
        <p>Start a conversation with your friends.</p>
      </div>
    `;

    return;
  }

  const { data: profiles, error: profileError } =
    await supabaseClient
      .from("profiles")
      .select("user_id, username, is_online, last_seen")
      .in("user_id", friendIds);

  if (profileError) {
    console.error("Profiles error:", profileError.message);
    return;
  }

  friendIds.forEach(id => {
    const friend = (profiles || []).find(
      profile => profile.user_id === id
    );

    if (!friend) return;

    const item = document.createElement("button");

    item.className = "friend-chat-item";

    const name = document.createElement("strong");

    name.textContent = friend.username || "Friend";

    const status = document.createElement("small");

    status.textContent = friend.is_online
      ? "Online"
      : friend.last_seen
        ? "Last seen " + formatTime(friend.last_seen)
        : "Offline";

    item.appendChild(name);
    item.appendChild(status);

    item.addEventListener("click", () => {
      openChat(friend);
    });

    friendList.appendChild(item);
  });
}

// ========================================
// ========================================
// CHAT WITH YOU - COMPLETE JAVASCRIPT
// PART 3 / 4
// ========================================

// ========================================
// BOTTOM NAVIGATION
// ========================================

document.querySelectorAll(".nav-btn").forEach(button => {
  button.addEventListener("click", async () => {
    const tab = button.dataset.tab;

    document.querySelectorAll(".nav-btn").forEach(btn => {
      btn.classList.remove("active");
    });

    button.classList.add("active");

    document.querySelectorAll(".tab-panel").forEach(panel => {
      panel.classList.add("hidden");
    });

    const panel = document.getElementById(tab + "Panel");

    if (panel) {
      panel.classList.remove("hidden");
    }

    if (tab === "chats") {
      closeChat();
    } else {
      currentFriend = null;

      if (messageChannel) {
        supabaseClient.removeChannel(messageChannel);
        messageChannel = null;
      }

      if (typingChannel) {
        supabaseClient.removeChannel(typingChannel);
        typingChannel = null;
      }

      stopTyping();
    }

    if (tab === "updates") {
      await loadStatuses();
    }
  });
});

// ========================================
// PROFILE BUTTON
// ========================================

profileBtn.addEventListener("click", () => {
  const settings = document.querySelector(
    '.nav-btn[data-tab="settings"]'
  );

  if (settings) settings.click();
});

// ========================================
// LOGOUT
// ========================================

logoutBtn.addEventListener("click", async () => {
  try {
    stopHeartbeat();

    if (statusRefreshTimer) {
      clearInterval(statusRefreshTimer);
      statusRefreshTimer = null;
    }

    const channels = [
      messageEventsChannel,
      messageChannel,
      typingChannel,
      presenceChannel,
      statusChannel
    ];

    for (const channel of channels) {
      if (channel) {
        await supabaseClient.removeChannel(channel);
      }
    }

    messageEventsChannel = null;
    messageChannel = null;
    typingChannel = null;
    presenceChannel = null;
    statusChannel = null;

    stopTyping();

    await supabaseClient.auth.signOut();

    currentUser = null;
    currentFriend = null;

    showLogin();

  } catch (error) {
    notify("Logout failed: " + error.message);
  }
});

// ========================================
// VISIBILITY STATUS
// ========================================

document.addEventListener("visibilitychange", async () => {
  if (!currentUser) return;

  if (document.visibilityState === "visible") {
    startHeartbeat();
  } else {
    await setOnline(false);
  }
});

// ========================================
// STATUS ELEMENTS
// ========================================

const statusFileInput =
  document.getElementById("statusFileInput");

const addStatusBtn =
  document.getElementById("addStatusBtn");

// ========================================
// STATUS BUTTON
// ========================================

if (addStatusBtn && statusFileInput) {
  addStatusBtn.addEventListener("click", () => {
    statusFileInput.click();
  });

  statusFileInput.addEventListener("change", async event => {
    const file = event.target.files?.[0];

    if (file) {
      await uploadStatus(file);
    }

    event.target.value = "";
  });
}

// ========================================
// UPLOAD PHOTO / VIDEO STATUS
// ========================================

async function uploadStatus(file) {
  if (!currentUser || !file) return;

  const isImage = file.type.startsWith("image/");
  const isVideo = file.type.startsWith("video/");

  if (!isImage && !isVideo) {
    notify("Please select a photo or video.");
    return;
  }

  const maxSize = isVideo
    ? 30 * 1024 * 1024
    : 10 * 1024 * 1024;

  if (file.size > maxSize) {
    notify(
      isVideo
        ? "Video must be below 30 MB."
        : "Photo must be below 10 MB."
    );
    return;
  }

  try {
    const extension =
      file.name.split(".").pop().toLowerCase();

    const fileName =
      Date.now() + "-" + crypto.randomUUID() + "." + extension;

    const mediaPath =
      `${currentUser.id}/${fileName}`;

    notify("Uploading status...");

    const { error: uploadError } =
      await supabaseClient.storage
        .from("chat-status")
        .upload(mediaPath, file, {
          contentType: file.type,
          upsert: false
        });

    if (uploadError) throw uploadError;

    const createdAt = new Date();

    const expiresAt = new Date(
      createdAt.getTime() + 24 * 60 * 60 * 1000
    );

    const { error: insertError } =
      await supabaseClient
        .from("statuses")
        .insert({
          user_id: currentUser.id,
          media_path: mediaPath,
          media_type: isVideo ? "video" : "image",
          caption: "",
          created_at: createdAt.toISOString(),
          expires_at: expiresAt.toISOString()
        });

    if (insertError) {
      await supabaseClient.storage
        .from("chat-status")
        .remove([mediaPath]);

      throw insertError;
    }

    notify("Status uploaded successfully!");

    await loadStatuses();

  } catch (error) {
    console.error("Status upload error:", error);
    notify(error.message || "Status upload failed.");
  }
}

// ========================================
// LOAD ACTIVE STATUSES
// ========================================

async function loadStatuses() {
  if (!currentUser) return;

  const myList =
    document.getElementById("myStatusList");

  const friendsList =
    document.getElementById("friendsStatusList");

  if (!myList || !friendsList) return;

  myList.innerHTML = `
    <p class="description">Loading your statuses...</p>
  `;

  friendsList.innerHTML = `
    <p class="description">Loading updates...</p>
  `;

  const now = new Date().toISOString();

  const { data: statuses, error } =
    await supabaseClient
      .from("statuses")
      .select("*")
      .gt("expires_at", now)
      .order("created_at", {
        ascending: false
      });

  if (error) {
    console.error("Status loading error:", error.message);

    myList.textContent = "Unable to load statuses.";
    friendsList.textContent = "Unable to load updates.";

    return;
  }

  const allStatuses = statuses || [];

  const myStatuses = allStatuses.filter(
    status => status.user_id === currentUser.id
  );

  const friendStatuses = allStatuses.filter(
    status => status.user_id !== currentUser.id
  );

  myList.innerHTML = "";
  friendsList.innerHTML = "";

  if (myStatuses.length === 0) {
    myList.innerHTML = `
      <p class="description">You haven't posted a status yet.</p>
    `;
  }

  if (friendStatuses.length === 0) {
    friendsList.innerHTML = `
      <p class="description">No updates yet.</p>
    `;
  }

  for (const status of myStatuses) {
    const card = await createStatusCard(status, true);

    if (card) {
      myList.appendChild(card);
    }
  }

  const friendIds = [
    ...new Set(friendStatuses.map(status => status.user_id))
  ];

  let profiles = [];

  if (friendIds.length > 0) {
    const { data: profileData, error: profileError } =
      await supabaseClient
        .from("profiles")
        .select("user_id, username")
        .in("user_id", friendIds);

    if (profileError) {
      console.error("Status profiles error:", profileError.message);
    }

    profiles = profileData || [];
  }

  for (const status of friendStatuses) {
    const profile = profiles.find(
      item => item.user_id === status.user_id
    );

    const card = await createStatusCard(
      status,
      false,
      profile?.username || "Friend"
    );

    if (card) {
      friendsList.appendChild(card);
    }
  }
}

// ========================================
// CREATE STATUS CARD
// ========================================

async function createStatusCard(
  status,
  isMine,
  username = "Friend"
) {
  const { data: mediaData, error: mediaError } =
    await supabaseClient.storage
      .from("chat-status")
      .createSignedUrl(status.media_path, 3600);

  if (mediaError || !mediaData?.signedUrl) {
    console.error("Status media error:", mediaError);
    return null;
  }

  const card = document.createElement("div");
  card.className = "status-card";

  let thumbnail;

  if (status.media_type === "video") {
    thumbnail = document.createElement("video");
    thumbnail.muted = true;
    thumbnail.playsInline = true;
    thumbnail.preload = "metadata";
  } else {
    thumbnail = document.createElement("img");
    thumbnail.alt = "Status";
  }

  thumbnail.src = mediaData.signedUrl;

  const info = document.createElement("div");
  info.className = "status-info";

  const name = document.createElement("h4");

  name.textContent = isMine ? "My Status" : username;

  const time = document.createElement("p");

  time.textContent =
    formatTime(status.created_at) +
    (status.media_type === "video" ? " · Video" : " · Photo");

  info.append(name, time);

  const viewButton = document.createElement("button");

  viewButton.textContent = "View";

  viewButton.addEventListener("click", () => {
    openStatusViewer(status, mediaData.signedUrl);
  });

  card.append(thumbnail, info, viewButton);

  if (isMine) {
    const viewersButton = document.createElement("button");

    viewersButton.textContent = "Viewers";

    viewersButton.addEventListener("click", () => {
      loadStatusViewers(status.id);
    });

    card.appendChild(viewersButton);
  }

  return card;
}

// ========================================
// CHAT WITH YOU - COMPLETE JAVASCRIPT
// PART 4 / 4
// ========================================

// ========================================
// OPEN STATUS VIEWER
// ========================================

async function openStatusViewer(status, mediaUrl) {
  if (!currentUser || !status) return;

  // Record view only for another person's status
  if (status.user_id !== currentUser.id) {
    const { error } = await supabaseClient
      .from("status_views")
      .upsert({
        status_id: status.id,
        viewer_id: currentUser.id
      }, {
        onConflict: "status_id,viewer_id",
        ignoreDuplicates: true
      });

    if (error) {
      console.error("Status view error:", error.message);
    }
  }

  const viewer = document.createElement("div");

  viewer.style.cssText = `
    position:fixed;
    inset:0;
    z-index:99999;
    background:#09070f;
    display:flex;
    flex-direction:column;
    align-items:center;
    justify-content:center;
    padding:15px;
  `;

  const close = document.createElement("button");

  close.textContent = "✕ Close";

  close.style.cssText = `
    position:absolute;
    top:20px;
    right:20px;
    background:#9333ea;
    color:white;
    border:0;
    padding:11px 17px;
    border-radius:10px;
    font-size:14px;
  `;

  close.addEventListener("click", () => {
    const video = viewer.querySelector("video");

    if (video) video.pause();

    viewer.remove();
  });

  if (status.media_type === "video") {
    const video = document.createElement("video");

    video.src = mediaUrl;
    video.controls = true;
    video.autoplay = true;
    video.playsInline = true;

    video.style.cssText = `
      max-width:100%;
      max-height:75vh;
      border-radius:12px;
    `;

    viewer.appendChild(video);
  } else {
    const image = document.createElement("img");

    image.src = mediaUrl;
    image.alt = "Status photo";

    image.style.cssText = `
      max-width:100%;
      max-height:75vh;
      object-fit:contain;
      border-radius:12px;
    `;

    viewer.appendChild(image);
  }

  const caption = document.createElement("p");

  caption.textContent = status.caption || "";

  caption.style.cssText = `
    color:white;
    margin-top:15px;
  `;

  viewer.append(caption, close);

  document.body.appendChild(viewer);

  if (status.user_id !== currentUser.id) {
    await loadStatuses();
  }
}

// ========================================
// LOAD STATUS VIEWERS
// ========================================

async function loadStatusViewers(statusId) {
  if (!currentUser || !statusId) return;

  try {
    const { data: views, error } = await supabaseClient
      .from("status_views")
      .select("viewer_id, viewed_at")
      .eq("status_id", statusId)
      .order("viewed_at", {
        ascending: false
      });

    if (error) throw error;

    const viewerIds = [
      ...new Set((views || []).map(view => view.viewer_id))
    ];

    let profiles = [];

    if (viewerIds.length > 0) {
      const { data, error: profileError } =
        await supabaseClient
          .from("profiles")
          .select("user_id, username")
          .in("user_id", viewerIds);

      if (profileError) throw profileError;

      profiles = data || [];
    }

    showStatusViewerList(views || [], profiles);

  } catch (error) {
    console.error("Status viewers error:", error);
    notify("Unable to load viewers: " + error.message);
  }
}

// ========================================
// SHOW STATUS VIEWER LIST
// ========================================

function showStatusViewerList(views, profiles) {
  const overlay = document.createElement("div");

  overlay.style.cssText = `
    position:fixed;
    inset:0;
    z-index:100000;
    background:rgba(0,0,0,.85);
    display:flex;
    align-items:center;
    justify-content:center;
    padding:20px;
  `;

  const box = document.createElement("div");

  box.style.cssText = `
    width:100%;
    max-width:380px;
    max-height:75vh;
    overflow-y:auto;
    background:#15111f;
    border:1px solid #302342;
    border-radius:16px;
    padding:20px;
    color:white;
  `;

  const heading = document.createElement("h3");

  heading.textContent =
    "Status Viewers (" + views.length + ")";

  heading.style.marginTop = "0";

  box.appendChild(heading);

  if (views.length === 0) {
    const empty = document.createElement("p");

    empty.textContent = "No one has viewed your status yet.";

    box.appendChild(empty);
  }

  views.forEach(view => {
    const profile = profiles.find(
      item => item.user_id === view.viewer_id
    );

    const row = document.createElement("div");

    row.style.cssText = `
      padding:12px;
      margin:8px 0;
      background:#1d1728;
      border-radius:10px;
    `;

    const name = document.createElement("strong");

    name.textContent = profile?.username || "User";

    const time = document.createElement("small");

    time.textContent = formatTime(view.viewed_at);

    time.style.cssText = `
      display:block;
      color:#aaa0b8;
      margin-top:5px;
    `;

    row.append(name, time);

    box.appendChild(row);
  });

  const close = document.createElement("button");

  close.textContent = "Close";

  close.style.cssText = `
    width:100%;
    margin-top:15px;
    padding:12px;
    background:#9333ea;
    color:white;
    border:0;
    border-radius:10px;
  `;

  close.addEventListener("click", () => overlay.remove());

  box.appendChild(close);
  overlay.appendChild(box);

  overlay.addEventListener("click", event => {
    if (event.target === overlay) {
      overlay.remove();
    }
  });

  document.body.appendChild(overlay);
}

// ========================================
// RESTORE LOGIN SESSION
// ========================================

async function initializeApp() {
  try {
    const { data, error } =
      await supabaseClient.auth.getSession();

    if (error) throw error;

    if (data.session) {
      currentUser = data.session.user;

      await startApp();
    } else {
      showLogin();
    }

  } catch (error) {
    console.error("Session error:", error);

    showLogin();
  }
}

// ========================================
// AUTH SESSION CHANGES
// ========================================

supabaseClient.auth.onAuthStateChange(
  (event, session) => {
    if (event === "SIGNED_OUT") {
      currentUser = null;
      currentFriend = null;
      showLogin();
    }
  }
);

// ========================================
// START APPLICATION
// ========================================

initializeApp();

// ========================================
// PROFILE FEATURE
// ========================================

let profileAvatarUrl = "";
let selectedProfilePhoto = null;

// OPEN PROFILE
document.getElementById("editProfileBtn")
  .addEventListener("click", async () => {

    if (!currentUser) {
      notify("Please login first");
      return;
    }

    document.querySelectorAll(".tab-panel")
      .forEach(panel => panel.classList.add("hidden"));

    document.getElementById("profilePanel")
      .classList.remove("hidden");

    await loadMyProfile();
  });

// BACK TO SETTINGS
document.getElementById("profileBackBtn")
  .addEventListener("click", () => {

    document.getElementById("profilePanel")
      .classList.add("hidden");

    document.getElementById("settingsPanel")
      .classList.remove("hidden");
  });

// LOAD PROFILE
async function loadMyProfile() {
  try {
    const { data, error } = await supabaseClient
      .from("profiles")
      .select("username, about, avatar_url")
      .eq("user_id", currentUser.id)
      .maybeSingle();

    if (error) throw error;

    if (data) {
      document.getElementById("profileUsernameInput").value =
        data.username || "";

      document.getElementById("profileAboutInput").value =
        data.about || "";

      profileAvatarUrl = data.avatar_url || "";

      if (profileAvatarUrl) {
        document.getElementById("profilePreview").src =
          profileAvatarUrl;
      }
    }

  } catch (error) {
    console.error("Profile load error:", error);
    notify("Could not load profile");
  }
}

// SELECT PROFILE PHOTO
document.getElementById("profilePhotoInput")
  .addEventListener("change", event => {

    const file = event.target.files[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      notify("Please select an image");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      notify("Photo must be under 5 MB");
      event.target.value = "";
      return;
    }

    selectedProfilePhoto = file;

    const previewUrl = URL.createObjectURL(file);

    document.getElementById("profilePreview").src =
      previewUrl;
  });

// SAVE PROFILE
document.getElementById("saveProfileBtn")
  .addEventListener("click", async () => {

    try {
      if (!currentUser) {
        notify("Please login first");
        return;
      }

      const username = document
        .getElementById("profileUsernameInput")
        .value.trim();

      const about = document
        .getElementById("profileAboutInput")
        .value.trim();

      if (!username) {
        notify("Enter your username");
        return;
      }

      const saveButton =
        document.getElementById("saveProfileBtn");

      saveButton.disabled = true;
      saveButton.textContent = "Saving...";

      // UPLOAD PHOTO IF SELECTED
      
const { data: sessionData } =
  await supabaseClient.auth.getSession();

const authId = sessionData.session?.user?.id;

if (!authId || authId !== currentUser.id) {
  throw new Error("Login session mismatch");
}
const safeName = selectedProfilePhoto.name
  
const filePath =
  `${authId}/${Date.now()}-${safeName}`;

const { data: uploadData, error: uploadError } =
  await supabaseClient.storage
    .from("profile-photos")
    .upload(filePath, selectedProfilePhoto, {
      upsert: false,
      contentType: selectedProfilePhoto.type
    });

if (uploadError) throw uploadError;

const { data: publicData } =
  supabaseClient.storage
    .from("profile-photos")
    .getPublicUrl(filePath);

profileAvatarUrl = publicData.publicUrl;

      // UPDATE PROFILE ROW
      const { error: updateError } =
        await supabaseClient
          .from("profiles")
          .update({
            username: username,
            about: about,
            avatar_url: profileAvatarUrl
          })
          .eq("user_id", currentUser.id);

      if (updateError) throw updateError;

      selectedProfilePhoto = null;

      notify("Profile saved successfully!");

      saveButton.textContent = "Save Profile";
      saveButton.disabled = false;

    } catch (error) {
      console.error("Profile save error:", error);
      notify(error.message || "Profile save failed");

      const saveButton =
        document.getElementById("saveProfileBtn");

      saveButton.textContent = "Save Profile";
      saveButton.disabled = false;
    }
  });
