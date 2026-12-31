#!/bin/bash
# Puts a finished version on the branch "live", where every app looks for its files, and writes the SQL that tells the apps about it.
# bash tools/live.sh <main|admin> <signed.apk> <key.pem> <notes.txt>
# Pages open inside the app by themselves. Only when android/ changed too, raise "shell" in package.json: then the phone installs the APK over the old one
# Then: check the files, push the branch, and run live.sql on the database. Nothing is announced before that.
set -e
APP=$1; APK=$2; KEY=$3; NOTES=$4; T=$(mktemp -d); V=$(node -p "require('./package.json').version"); C=$(node -p "require('./package.json').code"); S=$(node -p "require('./package.json').shell ?? $C")
unzip -q "$APK" 'assets/public/*' -d $T; rm -rf $T/assets/public/cordova*.js
[ -d ../sodai-live ] || { git fetch -q origin live 2>/dev/null && git worktree add -q ../sodai-live live || { git worktree add -q --orphan -b live ../sodai-live; }; }
node tools/release.mjs $APP $T/assets/public $T/out $KEY $C $S
mkdir -p ../sodai-live/f ../sodai-live/apk; cp $T/out/f/* ../sodai-live/f/; N=$([ $APP = admin ] && echo Sodai-Admin || echo Sodai)-$V.apk; cp "$APK" ../sodai-live/apk/$N
node -e "
const fs=require('fs'),c=require('crypto'),q=(s)=>s===null?'null':\"'\"+String(s).replaceAll(\"'\",\"''\")+\"'\",b=fs.readFileSync('$APK'),b2=JSON.parse(fs.readFileSync('$T/out/$APP.json'));
const u='https://raw.githubusercontent.com/TawhidAhmedgfx/Sodai/live/apk/$N';
fs.appendFileSync('live.sql', 'insert into public.app_releases (app,code,version,notes,url,shell,bundle,sha,size) values ('+[q('$APP'),$C,q('$V'),q(fs.readFileSync('$NOTES','utf8').trim()),q(u),$S,q(JSON.stringify(b2))+'::jsonb',q(c.createHash('sha256').update(b).digest('hex')),b.length].join(',')+');\n'+('$APP'==='main'?'update public.app_settings set apk_version='+$C+', apk_url='+q(u)+' where id;\n':''))"
rm -rf $T; echo "$APP $V ($C), pages for APK $S and newer"
