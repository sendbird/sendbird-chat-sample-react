import { useState, useRef } from 'react';
import { v4 as uuid } from 'uuid';

import SendbirdChat from '@sendbird/chat';
import {
    OpenChannelModule,
    OpenChannelHandler
} from '@sendbird/chat/openChannel';

import { SENDBIRD_INFO } from '../constants/constants';
import { timestampToTime } from '../utils/messageUtils';

let sb;

const OpenChannelBanUnbanUsers = (props) => {

    const [state, updateState] = useState({
        currentlyJoinedChannel: null,
        currentlyUpdatingChannel: null,
        currentlyJoinedChannelOperators: [],
        bannedUsers: [],
        messages: [],
        channels: [],
        showChannelCreate: false,
        messageInputValue: "",
        userNameInputValue: "",
        userIdInputValue: "",
        channelNameInputValue: "",
        settingUpUser: true,
        file: null,
        messageToUpdate: null,
        loading: false,
        error: false,
        isShowMembersList: false
    });

    // Keep the access token out of `state`, because `state` is printed to the console.
    const [accessToken, setAccessToken] = useState("");
    const [loginError, setLoginError] = useState("");

    //need to access state in message reeived callback
    const stateRef = useRef();
    stateRef.current = state;

    // Keep participants out of `state`, so updates that spread an older `state` don't undo changes to the list.
    const [participants, setParticipants] = useState([]);
    const channelHandlerIdRef = useRef(null);
    // Holds users who enter or exit while the list is being loaded. It's null when nothing is being loaded.
    const participantChangesRef = useRef(null);

    const loadParticipants = async (channel) => {
        const changes = [];
        participantChangesRef.current = changes;
        const [loadedParticipants, error] = await getParticipants(channel);
        if (participantChangesRef.current !== changes) {
            // A newer request has started, so ignore this result.
            return null;
        }
        participantChangesRef.current = null;
        if (error) {
            return error;
        }
        setParticipants(changes.reduce(applyParticipantChange, loadedParticipants));
        return null;
    }

    const changeParticipants = (change) => {
        participantChangesRef.current?.push(change);
        setParticipants((current) => applyParticipantChange(current, change));
    }

    const removeChannelHandler = () => {
        if (channelHandlerIdRef.current) {
            sb.openChannel.removeOpenChannelHandler(channelHandlerIdRef.current);
            channelHandlerIdRef.current = null;
        }
    }

    const onError = (error) => {
        updateState({ ...state, error: error.message });
        console.log(error);
    }

    const handleJoinChannel = async (channelUrl) => {
        const { channels, userIdInputValue } = state;
        updateState({ ...state, loading: true });
        const channelToJoin = channels.find((channel) => channel.url === channelUrl);
        const [channel, messages, error] = await joinChannel(channelToJoin);
        const [operators, operatorsError] = await getChannelOperators(channel);
        if (error) {
            return onError(error);
        }

        //listen for incoming messages
        // Every handler receives events from all the channels you've entered, so ignore the ones from other channels.
        const channelHandler = new OpenChannelHandler();
        channelHandler.onUserEntered = (channel, user) => {
            if (channel.url !== channelUrl) return;
            changeParticipants({ user, hasEntered: true });
        }

        channelHandler.onUserExited = (channel, user) => {
            if (channel.url !== channelUrl) return;
            changeParticipants({ user, hasEntered: false });
        }

        channelHandler.onMessageUpdated = (channel, message) => {
            if (channel.url !== channelUrl) return;
            const messageIndex = stateRef.current.messages.findIndex((item => item.messageId == message.messageId));
            const updatedMessages = [...stateRef.current.messages];
            updatedMessages[messageIndex] = message;
            updateState({ ...stateRef.current, messages: updatedMessages });
        }

        channelHandler.onMessageReceived = (channel, message) => {
            if (channel.url !== channelUrl) return;
            const updatedMessages = [...stateRef.current.messages, message];
            updateState({ ...stateRef.current, messages: updatedMessages });
        };

        channelHandler.onMessageDeleted = (channel, message) => {
            if (channel.url !== channelUrl) return;
            const updatedMessages = stateRef.current.messages.filter((messageObject) => {
                return messageObject.messageId !== message;
            });
            updateState({ ...stateRef.current, messages: updatedMessages });
        }
        // Remove the previous handler, so that handlers don't pile up each time you enter a channel.
        removeChannelHandler();
        // Set the loaded messages first, so that messages received while loading participants are kept.
        updateState({ ...state, loading: true, messages });
        channelHandlerIdRef.current = uuid();
        sb.openChannel.addOpenChannelHandler(channelHandlerIdRef.current, channelHandler);

        // Load participants after adding the handler, so that no one who enters or exits in between is missed.
        const participantsError = await loadParticipants(channel);
        if (participantsError) {
            removeChannelHandler();
            return onError(participantsError);
        }

        const isOperator = operators.find((operator) => userIdInputValue === operator.userId);
        const bannedUsers = (isOperator) ? await getBannedMembers(channel) : [];

        updateState({ ...stateRef.current, currentlyJoinedChannel: channel, loading: false, currentlyJoinedChannelOperators: operators, bannedUsers: bannedUsers })
    }

    const handleLeaveChannel = async () => {
        const { currentlyJoinedChannel } = state;
        // Leave the screen before waiting for the response, so that a late response can't change the channel entered next.
        removeChannelHandler();
        updateState({ ...state, currentlyJoinedChannel: null });
        try {
            await currentlyJoinedChannel.exit();
        } catch (error) {
            console.log(error);
        }

    }

    const handleCreateChannel = async () => {
        const { channelNameInputValue } = state;
        const [openChannel, error] = await createChannel(channelNameInputValue);
        if (error) {
            return onError(error);
        }
        const updatedChannels = [openChannel, ...state.channels];
        updateState({ ...state, channels: updatedChannels, showChannelCreate: false });
    }

    const handleDeleteChannel = async (channelUrl) => {
        const [channel, error] = await deleteChannel(channelUrl);
        if (error) {
            return onError(error);
        }
        const updatedChannels = state.channels.filter((channel) => {
            return channel.url !== channelUrl;
        });
        updateState({ ...state, channels: updatedChannels });
    }

    const handleUpdateChannel = async () => {
        const { currentlyUpdatingChannel, channelNameInputValue, channels } = state;
        const [updatedChannel, error] = await updateChannel(currentlyUpdatingChannel, channelNameInputValue);
        if (error) {
            return onError(error);
        }
        const indexToReplace = channels.findIndex((channel) => channel.url === currentlyUpdatingChannel.channelUrl);
        const updatedChannels = [...channels];
        updatedChannels[indexToReplace] = updatedChannel;
        updateState({ ...state, channels: updatedChannels, currentlyUpdatingChannel: null });
    }

    const toggleChannelDetails = (channel) => {
        if (channel) {
            updateState({ ...state, currentlyUpdatingChannel: channel });
        } else {
            updateState({ ...state, currentlyUpdatingChannel: null });
        }
    }

    const toggleShowCreateChannel = () => {
        updateState({ ...state, showChannelCreate: !state.showChannelCreate });
    }

    const onChannelNamenIputChange = (e) => {
        const channelNameInputValue = e.currentTarget.value;
        updateState({ ...state, channelNameInputValue });
    }

    const onUserNameInputChange = (e) => {
        const userNameInputValue = e.currentTarget.value;
        updateState({ ...state, userNameInputValue });
    }

    const onUserIdInputChange = (e) => {
        const userIdInputValue = e.currentTarget.value;
        updateState({ ...state, userIdInputValue });
    }

    const onMessageInputChange = (e) => {
        const messageInputValue = e.currentTarget.value;
        updateState({ ...state, messageInputValue });
    }

    const sendMessage = async () => {
        const { messageToUpdate, currentlyJoinedChannel, messages } = state;

        if (messageToUpdate) {
            const userMessageUpdateParams = {};
            userMessageUpdateParams.message = state.messageInputValue;
            const updatedMessage = await currentlyJoinedChannel.updateUserMessage(messageToUpdate.messageId, userMessageUpdateParams)
            const messageIndex = messages.findIndex((item => item.messageId == messageToUpdate.messageId));
            messages[messageIndex] = updatedMessage;
            updateState({ ...state, messages: messages, messageInputValue: "", messageToUpdate: null });
        } else {
            const userMessageParams = {};
            userMessageParams.message = state.messageInputValue;
            currentlyJoinedChannel.sendUserMessage(userMessageParams).onSucceeded((message) => {
                const updatedMessages = [...messages, message];
                updateState({ ...state, messages: updatedMessages, messageInputValue: "" });

            }).onFailed((error) => {
                console.log(error)
                console.log("failed")
            });

        }
    }

    const onFileInputChange = async (e) => {
        if (e.currentTarget.files && e.currentTarget.files.length > 0) {
            const { currentlyJoinedChannel, messages } = state;
            const fileMessageParams = {};
            fileMessageParams.file = e.currentTarget.files[0];
            currentlyJoinedChannel.sendFileMessage(fileMessageParams).onSucceeded((message) => {
                const updatedMessages = [...messages, message];
                updateState({ ...state, messages: updatedMessages, messageInputValue: "", file: null });

            }).onFailed((error) => {
                console.log(error)
                console.log("failed")
            });
        }
    }

    const handleDeleteMessage = async (messageToDelete) => {
        const { currentlyJoinedChannel } = state;
        await deleteMessage(currentlyJoinedChannel, messageToDelete); // Delete

    }

    const updateMessage = async (message) => {
        updateState({ ...state, messageToUpdate: message, messageInputValue: message.message });
    }

    const setupUser = async () => {
        const { userNameInputValue, userIdInputValue } = state;
        if (!userIdInputValue || !accessToken) {
            setLoginError("Enter a user ID and an access token.");
            return;
        }
        setLoginError("");

        const sendbirdChat = await SendbirdChat.init({
            appId: SENDBIRD_INFO.appId,
            localCacheEnabled: true,
            modules: [new OpenChannelModule()]
        });



        try {
            await sendbirdChat.connect(userIdInputValue, accessToken);
        } catch (error) {
            console.log(error);
            setLoginError(`Failed to connect: ${error.message}`);
            return;
        }
        setAccessToken("");
        await sendbirdChat.setChannelInvitationPreference(true);

        const userUpdateParams = {};
        userUpdateParams.nickname = userNameInputValue;
        userUpdateParams.userId = userIdInputValue;
        await sendbirdChat.updateCurrentUserInfo(userUpdateParams);

        sb = sendbirdChat;
        updateState({ ...state, loading: true });
        const [channels, error] = await loadChannels();
        if (error) {
            return onError(error);
        }
        updateState({ ...state, channels: channels, loading: false, settingUpUser: false });
    }

    const toggleMembersList = () => {
      updateState({ ...state, isShowMembersList: !state.isShowMembersList });
    }

    const handleOperator = async (callbackName, user) => {
      const { currentlyJoinedChannel } = state;

      try {
          await currentlyJoinedChannel[callbackName]([user.userId]);
          const [operators, operatorsError] = await getChannelOperators(currentlyJoinedChannel);
          if (stateRef.current.currentlyJoinedChannel?.url !== currentlyJoinedChannel.url) {
              return;
          }
          updateState({ ...stateRef.current, currentlyJoinedChannelOperators: operators })
      } catch (error) {
          console.log("Error");
          console.log(error);
      }
  }

  const registerUnregisterAnOperator = (user, isOperator) => {
      if(isOperator) {
          handleOperator("removeOperators", user);
          alert("Operator was unregister");
      } else {
          handleOperator("addOperators", user);
          alert("Operator was register");
      }
  }

  const banUnbanUser = async (user, callbackName) => {
    const { currentlyJoinedChannel, currentlyJoinedChannelOperators, userIdInputValue } = state;
    const isOperator = currentlyJoinedChannelOperators.find((operator) => userIdInputValue === operator.userId);

    if(isOperator) {
      try {
        if(callbackName === "ban") {
          await currentlyJoinedChannel.banUser(user, 1000000, "just banned");
          if (stateRef.current.currentlyJoinedChannel?.url === currentlyJoinedChannel.url) {
              changeParticipants({ user, hasEntered: false });
          }
        } else {
          await currentlyJoinedChannel.unbanUser(user);
        }
      } catch (error) {
          console.log("Error");
          console.log(error);
      }

      const bannedUsers = await getBannedMembers(currentlyJoinedChannel);

      if (stateRef.current.currentlyJoinedChannel?.url !== currentlyJoinedChannel.url) {
          return;
      }
      updateState({ ...stateRef.current, bannedUsers: bannedUsers });
    }
  }

    if (state.loading) {
        return <div>Loading...</div>
    }

    if (state.error) {
        return <div className="error">{state.error} check console for more information.</div>
    }

    console.log('- - - - State object very useful for debugging - - - -');
    console.log({ ...state, participants });

    return (
        <>
            <CreateUserForm
                setupUser={setupUser}
                userNameInputValue={state.userNameInputValue}
                userIdInputValue={state.userIdInputValue}
                settingUpUser={state.settingUpUser}
                accessToken={accessToken}
                onAccessTokenChange={(e) => setAccessToken(e.currentTarget.value)}
                loginError={loginError}
                onUserIdInputChange={onUserIdInputChange}
                onUserNameInputChange={onUserNameInputChange} />
            <ChannelList
                channels={state.channels}
                toggleChannelDetails={toggleChannelDetails}
                handleJoinChannel={handleJoinChannel}
                toggleShowCreateChannel={toggleShowCreateChannel}
                handleDeleteChannel={handleDeleteChannel} />
            <ChannelDetails
                currentlyUpdatingChannel={state.currentlyUpdatingChannel}
                handleUpdateChannel={handleUpdateChannel}
                onChannelNamenIputChange={onChannelNamenIputChange}
                toggleChannelDetails={toggleChannelDetails} />
            <ChannelCreate
                showChannelCreate={state.showChannelCreate}
                toggleShowCreateChannel={toggleShowCreateChannel}
                onChannelNamenIputChange={onChannelNamenIputChange}
                handleCreateChannel={handleCreateChannel} />
            <Channel
              currentlyJoinedChannel={state.currentlyJoinedChannel}
              operators={state.currentlyJoinedChannelOperators}
              userIdInputValue={state.userIdInputValue}
              handleLeaveChannel={handleLeaveChannel}
              toggleMembersList={toggleMembersList}>
                <MessagesList
                    messages={state.messages}
                    handleDeleteMessage={handleDeleteMessage}
                    updateMessage={updateMessage}
                />
                <MessageInput
                    value={state.messageInputValue}
                    onChange={onMessageInputChange}
                    sendMessage={sendMessage}
                    fileSelected={state.file}
                    onFileInputChange={onFileInputChange} />
            </Channel>
            <MembersList
                toggleMembersList={toggleMembersList}
                isShowMembersList={state.isShowMembersList}
                users={participants}
                userIdInputValue={state.userIdInputValue}
                operators={state.currentlyJoinedChannelOperators}
                bannedUsers={state.bannedUsers}
                registerUnregisterAnOperator={registerUnregisterAnOperator}
                banUnbanUser={banUnbanUser}
            />
        </>
    );
};

// Chat UI Components
const ChannelList = ({ channels, handleJoinChannel, toggleShowCreateChannel, handleDeleteChannel, toggleChannelDetails }) => {
    return (
        <div className='channel-list'>
            <div className="channel-type">
                <h1>Open Channels</h1>
                <button className="channel-create-button" onClick={toggleShowCreateChannel}>Create Channel</button>
            </div>
            {
                channels.map(channel => {
                    const userIsOperator = channel.operators.some((operator) => operator.userId === sb.currentUser.userId)
                    return (
                        <div key={channel.url} className="channel-list-item" >
                            <div className="channel-list-item-name"
                                onClick={() => { handleJoinChannel(channel.url) }}>
                                {channel.name}
                            </div>
                            {userIsOperator &&
                                <div>
                                    <button className="control-button" onClick={() => toggleChannelDetails(channel)}>
                                        <img className="channel-icon" src='/icon_edit.png' />

                                    </button>
                                    <button className="control-button" onClick={() => handleDeleteChannel(channel.url)}>
                                        <img className="channel-icon" src='/icon_delete.png' />

                                    </button>
                                </div>}
                        </div>);
                })
            }
        </div >);
}


const Channel = ({ currentlyJoinedChannel, handleLeaveChannel, children, toggleMembersList, operators, userIdInputValue }) => {
    if (currentlyJoinedChannel) {
        const isOperator = operators.find((operator) => userIdInputValue === operator.userId)
        return <div className="channel">
            <ChannelHeader>{currentlyJoinedChannel.name}</ChannelHeader>
            <div>
                <button className="leave-channel" onClick={handleLeaveChannel}>Exit Channel</button>
                {isOperator && <button className="leave-channel register-as-operator-btn" onClick={toggleMembersList}>Open users list</button>}
            </div>
            <div>{children}</div>
        </div>;

    }
    return <div className="channel"></div>;

}

const ChannelHeader = ({ children }) => {
    return <div className="channel-header">{children}</div>;

}

const MessagesList = ({ messages, handleDeleteMessage, updateMessage }) => {
    return messages.map(message => {
        return (
            <div key={message.messageId} className="oc-message-item">
                <Message
                    handleDeleteMessage={handleDeleteMessage}
                    updateMessage={updateMessage}
                    message={message}
                />
            </div>);
    })
}

const Message = ({ message, updateMessage, handleDeleteMessage }) => {
    if (message.url) {
        return (
            <div className="oc-message">
                <div>{timestampToTime(message.createdAt)}</div>

                <div className="oc-message-sender-name">{message.sender.nickname}{' '}</div>

                <img src={message.url} />
            </div >);
    }

    const messageSentByCurrentUser = message.sender.userId === sb.currentUser.userId;
    return (
        <div className="oc-message">
            <div>{timestampToTime(message.createdAt)}</div>

            <div className="oc-message-sender-name">{message.sender.nickname}{':'}</div>
            <div>{message.message}</div>

            {messageSentByCurrentUser && <>
                <button className="control-button" onClick={() => updateMessage(message)}>
                    <img className="oc-message-icon" src='/icon_edit.png' />
                </button>
                <button className="control-button" onClick={() => handleDeleteMessage(message)}>
                    <img className="oc-message-icon" src='/icon_delete.png' />
                </button>
            </>}


        </div >
    );

}

const MessageInput = ({ value, onChange, sendMessage, onFileInputChange }) => {
    return (
        <div className="message-input">
            <input
                placeholder="write a message"
                value={value}
                onChange={onChange} />

            <div className="message-input-buttons">
                <button className="send-message-button" onClick={sendMessage}>Send Message</button>
                <label className="file-upload-label" htmlFor="upload" >Select File</label>

                <input
                    id="upload"
                    className="file-upload-button"
                    type='file'
                    hidden={true}
                    onChange={onFileInputChange}
                    onClick={() => { }}
                />
            </div>

        </div>);
}

const ChannelDetails = ({
    currentlyUpdatingChannel,
    toggleChannelDetails,
    handleUpdateChannel,
    onChannelNamenIputChange
}) => {
    if (currentlyUpdatingChannel) {
        return <div className="overlay">
            <div className="overlay-content">

                <h3>Update Channel Details</h3>
                <div> Channel name</div>
                <input className="form-input" onChange={onChannelNamenIputChange} />

                <button className="form-button" onClick={() => toggleChannelDetails(null)}>Close</button>

                <button onClick={() => handleUpdateChannel()}>Update channel name</button>
            </div>
        </div >;
    }
    return null;
}

const ChannelCreate = ({
    showChannelCreate,
    toggleShowCreateChannel,
    handleCreateChannel,
    onChannelNamenIputChange
}) => {
    if (showChannelCreate) {
        return <div className="overlay">
            <div className="overlay-content">
                <div>
                    <h3>Create Channel</h3>
                </div>
                <div>Name</div>
                <input className="form-input" onChange={onChannelNamenIputChange} />
                <div>
                    <button className="form-button" onClick={handleCreateChannel}>Create</button>
                    <button className="form-button" onClick={toggleShowCreateChannel}>Cancel</button>
                </div>

            </div>
        </div >;
    }
    return null;
}

const CreateUserForm = ({
    setupUser,
    settingUpUser,
    userNameInputValue,
    userIdInputValue,
    onUserNameInputChange,
    onUserIdInputChange,
    accessToken,
    onAccessTokenChange,
    loginError
}) => {
    if (settingUpUser) {
        return <div className="overlay">
            <div className="overlay-content">
                <div>User ID</div>

                <input
                    onChange={onUserIdInputChange}
                    className="form-input"
                    type="text" value={userIdInputValue} />
                <div>Access token</div>
                <input
                    onChange={onAccessTokenChange}
                    className="form-input"
                    type="password"
                    autoComplete="off"
                    value={accessToken}
                />
                <div>User Nickname</div>
                <input
                    onChange={onUserNameInputChange}
                    className="form-input"
                    type="text" value={userNameInputValue} />
                {loginError && <div className="login-error">{loginError}</div>}
                <div>

                    <button
                        className="user-submit-button"
                        onClick={setupUser}>Connect</button>
                </div>
            </div>

        </div>
    } else {
        return null;
    }

}

const MembersList = ({ toggleMembersList, isShowMembersList, users, registerUnregisterAnOperator, userIdInputValue, operators, banUnbanUser, bannedUsers }) => {
  if (isShowMembersList && users) {
      return <div className="members-list oc-members-list">
          <button onClick={toggleMembersList}>Close</button>
          {users.map((user) => {
              const isOperator = operators.find((operator) => user.userId === operator.userId);
              const userIsNotSender = (user.userId !== userIdInputValue);
              return(
                <div key={user.userId}>
                  <div key={user.userId} className="member-item-wrapper">
                    <div className="member-item">
                      {user.nickname}
                      {isOperator && <img className="message-icon" src='/operator_icon.png' />}
                    </div>
                    {userIsNotSender &&
                      <>
                        <button onClick={() => registerUnregisterAnOperator(user, isOperator)}>
                          {isOperator ? "Unregister as operator" : "Register as operator"}
                        </button>
                        <button className="member-list-btn" onClick={() => banUnbanUser(user, "ban")}>Ban</button>
                      </>}
                  </div>
                </div>
              )
            })}
            {(bannedUsers.length !== 0) && <div>
              <h3>Banned users</h3>
              {bannedUsers.map((user) => {
                return(<div key={user.userId} className="member-item-wrapper">
                  <div className="member-item">{user.nickname}</div>
                  <button className="member-list-btn" onClick={() => banUnbanUser(user, "unban")}>Unban</button>
                </div>)
              })}
            </div>}
        </div>;
    } else {
        return null;
    }
}


// Helpful functions that call Sendbird
const loadChannels = async () => {
    try {
        const openChannelQuery = sb.openChannel.createOpenChannelListQuery({ limit: 30 });
        const channels = await openChannelQuery.next();
        return [channels, null];

    } catch (error) {
        return [null, error];
    }

}

const joinChannel = async (channel) => {
    try {
        await channel.enter();
        //list all messages
        const messageListParams = {};
        messageListParams.nextResultSize = 20;
        const messages = await channel.getMessagesByTimestamp(0, messageListParams);
        return [channel, messages, null];
    } catch (error) {
        return [null, null, error]
    }
}


const createChannel = async (channelName) => {
    try {
        const openChannelParams = {};
        openChannelParams.name = channelName;
        openChannelParams.operatorUserIds = [sb.currentUser.userId];
        const openChannel = await sb.openChannel.createChannel(openChannelParams);
        return [openChannel, null];
    } catch (error) {
        return [null, error];
    }

}

const deleteChannel = async (channelUrl) => {
    try {
        const channel = await sb.openChannel.getChannel(channelUrl);
        await channel.delete();
        return [channel, null];
    } catch (error) {
        return [null, error];
    }

}

const updateChannel = async (currentlyUpdatingChannel, channelNameInputValue) => {
    try {
        const channel = await sb.openChannel.getChannel(currentlyUpdatingChannel.url);
        const openChannelParams = {};
        openChannelParams.name = channelNameInputValue;

        openChannelParams.operatorUserIds = [sb.currentUser.userId];

        const updatedChannel = await channel.updateChannel(openChannelParams);
        return [updatedChannel, null];
    } catch (error) {
        return [null, error];
    }
}

const deleteMessage = async (currentlyJoinedChannel, messageToDelete) => {
    await currentlyJoinedChannel.deleteMessage(messageToDelete);
}

const applyParticipantChange = (participants, { user, hasEntered }) => {
    const otherParticipants = participants.filter((item) => item.userId !== user.userId);
    return hasEntered ? [...otherParticipants, user] : otherParticipants;
}

const getParticipants = async (channel) => {
    try {
        const participantQuery = channel.createParticipantListQuery({ limit: 100 });
        const participants = await participantQuery.next();
        return [participants, null];
    } catch (error) {
        return [null, error];
    }
}

const getChannelOperators = async (channel) => {
  try {
    const query = channel.createOperatorListQuery();
    const operators = await query.next();
    return [operators, null];
  } catch (error) {
    return [null, error];
  }
}

const getBannedMembers = async (channel) => {
  try {
    const listQuery = channel.createBannedUserListQuery();
    const bannedUsers = await listQuery.next();
    
    return bannedUsers;
  } catch (error) {
    console.log("Error");
    console.log(error);
  }
}

export default OpenChannelBanUnbanUsers;