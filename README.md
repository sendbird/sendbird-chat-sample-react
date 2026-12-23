# Sendbird Chat SDK React Sample
> Note: This sample is a Chat SDK sample, not the UIKit React sample.
> [Visit here if you are looking for the **UIKit React sample**.](https://github.com/sendbird/sendbird-uikit-react/tree/main/samples)

![React sample](/react-sample.gif?raw=true "react sample")

## Overview
A simple react app that demonstrates how to use the Sendbird [Chat SDK](https://sendbird.com/docs/chat).

## Requirement
A Sendbird [account](https://dashboard.sendbird.com/auth/signup).
Node version >16 is required. Download [here](https://nodejs.org/en/).

## Setup
Replace {YOUR_SENDBIRD_APP_ID} in constants.js with yout Sendbird app ID. 
To get the ID  of your Sendbird application, sign in to your dashboard, select the application, go to the Settings > Application > General, and then check the Application ID.

### Create test users and access tokens
The samples log in with a user ID and an access token. Use the [Sendbird CLI](https://tools.docs.sendbird.com/readme/quickstart) 0.7.0 or later, which requires Node.js 22.23.4+ (22.x) or 24.22.1+ (24.x), to create three test users with an access token. In `sendbird setup`, select the application you use for this sample and save it as the default.

```bash
npm install -g @sendbird/cli@latest
sendbird setup
sendbird chat user create --user-id sample-user-1 --nickname "Sample User 1" --profile-url "" --issue-access-token true --secret-output ~/sample-user-1.json --yes
sendbird chat user create --user-id sample-user-2 --nickname "Sample User 2" --profile-url "" --issue-access-token true --secret-output ~/sample-user-2.json --yes
sendbird chat user create --user-id sample-user-3 --nickname "Sample User 3" --profile-url "" --issue-access-token true --secret-output ~/sample-user-3.json --yes
```

Each command saves the user to a new file in your home directory. Open the file, and use the `access_token` value to log in.

The group channel samples show the users in `TEST_USERS` in `src/constants/constants.js` when you create a channel or invite members. If you create users with other IDs, change `TEST_USERS` to match.

To get a token for an existing user, run the following command. It replaces the user's current token. The output file must not exist yet, so use a new file name each time.

```bash
sendbird chat user token issue --id USER_ID --secret-output ~/USER_ID-token.json --yes
```

The samples keep the access token only in memory, so enter it again each time you reload the page or open another sample. Don't put an access token in source code, `.env` files, or URLs.

## Install
run `npm install`

## Running the app

run `npm start`

Open [http://localhost:3000](http://localhost:3000) to view it in the browser.

## Build with Claude Code or Codex

The [Sendbird Client Plugin](https://tools.docs.sendbird.com/plugins/client) is Sendbird's official plugin for Claude Code and Codex. It adds Sendbird Chat, UIKit, and Calls (1-to-1 voice and video calls) to iOS, Android, React, and React Native apps, writing code from Sendbird documentation and the Sendbird SDK installed in your project. Its source is at [sendbird/sendbird-client-plugin](https://github.com/sendbird/sendbird-client-plugin).

The [Sendbird CLI plugin](https://tools.docs.sendbird.com/plugins/cli) signs you in to Sendbird and manages your apps, users, and channels, and the Client Plugin can take the App ID from the app you choose there. The CLI plugin needs Node.js 22.23.4 or a later 22.x release, or 24.22.1 or a later 24.x release, and its setup installs the Sendbird CLI with npm if it is missing.

In Claude Code:

```bash
claude plugin marketplace add sendbird/sendbird-plugins
claude plugin install sendbird-client@sendbird
claude plugin install sendbird-cli@sendbird
```

Open this sample's folder in a new session and run `/sendbird-cli:sendbird-setup` to sign in and choose your app. Then ask for a feature, for example "add typing indicators to the channel screen".

In Codex:

```bash
codex plugin marketplace add sendbird/sendbird-plugins
codex plugin add sendbird-client@sendbird
codex plugin add sendbird-cli@sendbird
```

Start a new session. When Codex shows **Hooks need review**, choose **Review hooks**, check what each hook runs, and press `t` to trust them. Then call `$sendbird-cli:sendbird-setup` in this sample's folder to sign in and choose your app, and ask for a feature, for example "add typing indicators to the channel screen".

The Client Plugin runs local shell scripts as hooks. Review [What runs on your machine](https://github.com/sendbird/sendbird-client-plugin#what-runs-on-your-machine) before installing.

## Considerations in real world app
 - In this sample repo you enter an access token that you created with the Sendbird CLI. In production, your server should issue the token and send it to your app after the user logs in to your service. See [authentication](https://sendbird.com/docs/chat/v3/javascript/guides/authentication#2-connect-to-sendbird-server-with-a-user-id-and-a-token).
 - Typescript types are available from the Sendbird Chat SDK if you are building with TS.
 - Chat is based around user generated input so consider mitigations against XSS attacks.
 - Pagination of channel and message lists will be a must have in any real world application.



# Gotchas
 - Hot reload can cause issues with the Sendbird Websocket connection while developing. Work around here https://github.com/facebook/create-react-app/issues/2519#issuecomment-318867289




