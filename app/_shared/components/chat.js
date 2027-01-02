'use client';


import { useState, useEffect, useRef, useMemo } from 'react';
import { FiArrowLeft, FiSend, FiChevronDown, FiSearch, FiMessageSquare } from 'react-icons/fi';

import styles from './css/chat.module.css';
import { Spinner } from '../ui/parts';
import config from '../../../utils/config';
import { makeid } from '../../../utils/fn';

export default function ChatInterface({
  auth,
  session,
  send,
  rooms,
  setRooms,
  chats,
  setChats,
  currentRoom,
  setCurrentRoom,
  onUpdate,
  setUpdate
}) {
  const [newMessage, setNewMessage] = useState('');
  const [query, setQuery] = useState('');


  const scrollRef = useRef(null);
  const prevScroll = useRef(0);
  const [scrollState, setScrollState] = useState('bottom');// 'top', 'bottom', or null
  useEffect(() => {
    const handleScroll = () => {
      const el = scrollRef.current;
      if (!el) return;
      const current = el.scrollTop;
      if (current < prevScroll.current && scrollState !== 'top') {
        setScrollState('top');
      } else if (current > prevScroll.current && scrollState !== 'bottom') {
        setScrollState('bottom');
      };
      prevScroll.current = current;
    };

    const el = scrollRef.current;
    el?.addEventListener('scroll', handleScroll);

    return () => el?.removeEventListener('scroll', handleScroll);
  }, [scrollState, currentRoom]);


  useEffect(() => {
    if (rooms) return;
    async function serverData() {
      try {
        const res = await fetch(config.SERVER_URL + '/seller/chat_rooms', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${auth}`

          },
          body: JSON.stringify({ session_id: session }),
        });
        if (!res.ok) {
          throw new Error(`Error: ${res.statusText}`);
        };
        const result = await res.json();
        if (result.data.status) {
          setRooms(result.data.data);
        } else throw Error('error');
      } catch (e) {
        console.log(e);
      };
    };
    serverData();
  }, []);

  useEffect(() => {
    if (!onUpdate) return;
    const doc = scrollRef.current;
    if (doc && scrollState !== 'top') {
      doc.scrollTo({ top: doc.scrollHeight, behavior: "smooth" });
      setUpdate(0);
    };
  }, [onUpdate, scrollState]);

  const scrollDown = () => {
    const doc = scrollRef.current;
    if (doc) doc.scrollTo({ top: doc.scrollHeight, behavior: "smooth" });
  };

  useEffect(() => {
    if (!currentRoom) return;
    async function serverData() {
      if (chats[currentRoom.chatid]) return;
      try {
        const res = await fetch(config.SERVER_URL + '/seller/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${auth}`

          },
          body: JSON.stringify({
            id: currentRoom.chatid,
            session_id: session
          }),
        });
        if (!res.ok) {
          throw new Error(`Error: ${res.statusText}`);
        };
        const result = await res.json();
        if (result.data.status) {
          setChats(prev => ({ ...prev, [currentRoom.chatid]: result.data.message }));
        } else throw Error('error');
      } catch (e) {
        console.log(e);
      };
    };
    serverData();
  }, [currentRoom, chats]);
  const selectRoom = (roomId) => {
    const info = rooms.find(a => a.chatid === roomId);
    setCurrentRoom(info);
  };

  const sendMessage = () => {
    if (!newMessage.trim()) return;
    const chat_s = { ...chats[currentRoom.chatid] };
    if (!chat_s.today) chat_s.today = [];
    chat_s.today.push({
      id: makeid(3, 'int'),
      text: newMessage,
      img: null,
      type: 'sent',
      seen: 0,
      time: new Date().toLocaleDateString('en-US', config.time_option)
    });
    send({
      path: 'chats',
      event: 'seller_user_chat',
      data: {
        chat_id: currentRoom.chatid,
        auth: auth,
        message: newMessage,
        attachments: []
      }
    });
    setChats(prev => ({
      ...prev,
      [currentRoom.chatid]: chat_s
    }));
    setNewMessage('');
  };


  const handleKeyPress = (e) => {
    if (e.key === 'Enter') {
      sendMessage();
    }
  };

  const visibleRooms = useMemo(() => {
    if (!Array.isArray(rooms)) return [];
    const q = query.trim().toLowerCase();
    return q ? rooms.filter((r) => String(r.username || '').toLowerCase().includes(q)) : rooms;
  }, [rooms, query]);

  const conversation = currentRoom ? chats[currentRoom.chatid] : null;
  const online = currentRoom?.status === 'online';

  return (
    <div className={styles.appContainer} data-open={Boolean(currentRoom)}>
      {/* conversation list */}
      <aside className={styles.sidebar} aria-label="Customer chats">
        <div className={styles.sidebarHeader}>
          <div className={styles.sidebarTitle}>
            <h2>Customer chats</h2>
            {Array.isArray(rooms) && <span className={styles.count}>{rooms.length}</span>}
          </div>
          <label className={styles.search}>
            <FiSearch size={16} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search"
              aria-label="Search customers"
            />
          </label>
        </div>

        <ul className={styles.roomList}>
          {!rooms ? (
            Array.from({ length: 6 }, (_, i) => (
              <li key={i} className={styles.skeletonRow} aria-hidden="true">
                <span style={{ width: 40, height: 40, borderRadius: '50%' }} />
                <span style={{ flex: 1, height: 12 }} />
              </li>
            ))
          ) : visibleRooms.length === 0 ? (
            <li className={styles.listState}>{query ? 'No customer matches this search' : 'No chats yet'}</li>
          ) : visibleRooms.map((room) => (
            <li key={room.chatid}>
              <button
                type="button"
                className={`${styles.roomItem} ${currentRoom?.chatid === room.chatid ? styles.active : ''}`}
                aria-current={currentRoom?.chatid === room.chatid ? 'true' : undefined}
                onClick={() => selectRoom(room.chatid)}
              >
                <Avatar room={room} />
                <span className={styles.roomInfo}>
                  <span className={styles.userRow}>
                    <span className={styles.username}>{room.username}</span>
                    <span className={styles.time}>{new Date(room.messaged_time).toLocaleString('en-IN', config.time_option)}</span>
                  </span>
                  <span className={styles.lastMessage} style={{ display: 'block' }}>{room.last_message}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      {/* open conversation */}
      <section className={styles.chatArea} aria-label="Conversation">
        {!currentRoom ? (
          <div className={styles.chatEmpty}>
            <FiMessageSquare size={32} aria-hidden="true" />
            <strong>Select a chat</strong>
            <span>Customer messages about your products show up here</span>
          </div>
        ) : (
          <>
            <header className={styles.chatHeader}>
              <button type="button" className={styles.backButton} onClick={() => setCurrentRoom(false)} aria-label="Back to chats">
                <FiArrowLeft size={18} />
              </button>
              <Avatar room={currentRoom} small />
              <div style={{ minWidth: 0 }}>
                <h3>{currentRoom.username}</h3>
                <span className={`${styles.presence} ${online ? styles.presenceOnline : ''}`}>
                  {online
                    ? 'Online'
                    : `Last seen ${new Date(currentRoom.status).toLocaleTimeString('en-US', config.time_option)}`}
                </span>
              </div>
            </header>

            <div className={styles.messagesWrap}>
              <div className={styles.chatMessages} ref={scrollRef}>
                {!conversation ? (
                  <div className={styles.chatEmpty}><Spinner size={18} /></div>
                ) : Object.keys(conversation).length === 0 ? (
                  <div className={styles.chatEmpty}><span>No messages yet</span></div>
                ) : Object.entries(conversation).map(([day, list], index) => (
                  <div key={'chat-section' + index} className={styles.section}>
                    <div className={styles.dayDivider}>{day}</div>
                    {(list || []).map((msg, i) => (
                      <div
                        key={'chat' + i}
                        data-msg-id={msg.id}
                        className={`${styles.message} ${msg.type === 'received' ? styles.received : styles.sent}`}
                      >
                        <div className={styles.bubble}>
                          {msg.text}
                          {msg.image && <img src={msg.image} alt="Attachment" />}
                        </div>
                        <div className={styles.meta}>
                          <span>{new Date(msg.time).toLocaleTimeString('en-US', config.time_option)}</span>
                          {msg.type === 'sent' && (
                            <span className={msg.seen === 2 ? styles.seen : ''}>
                              {msg.seen === 0 ? 'Sent' : msg.seen === 1 ? 'Delivered' : 'Seen'}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
              {scrollState === 'top' && (
                <button type="button" className={styles.jump} onClick={scrollDown}>
                  {onUpdate ? <span className={styles.jumpCount}>{onUpdate}</span> : null}
                  Latest <FiChevronDown size={16} aria-hidden="true" />
                </button>
              )}
            </div>

            <div className={styles.chatInput}>
              <input
                type="text"
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                onKeyDown={handleKeyPress}
                placeholder="Write a message"
                aria-label="Message"
                autoComplete="off"
              />
              <button type="button" className={styles.sendButton} onClick={sendMessage} disabled={!newMessage.trim()} aria-label="Send">
                <FiSend size={18} />
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
};

// Customer photo, or their first letter when there is none. Green dot while online.
function Avatar({ room, small = false }) {
  const [broken, setBroken] = useState(false);
  const letter = String(room?.username || '?').trim().charAt(0).toUpperCase();
  return (
    <span className={`${styles.avatar} ${small ? styles.avatarSm : ''}`} aria-hidden="true">
      {room?.icon && !broken
        ? <img src={room.icon} alt="" onError={() => setBroken(true)} />
        : letter}
      {room?.status === 'online' && <span className={styles.onlineDot} />}
    </span>
  );
}
