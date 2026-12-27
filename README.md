# ギター落下譜
YouTubeの再生位置に同期し、アルペジオ、同時弾き、ストロークを練習できます。元のコード譜版と曲データ・再生処理を共有する構成で、独立して公開します。落下する音はコード進行に合わせた練習用伴奏です。

曲と同期位置は catalog.js、full-songs.js、additional-songs.js、timed-scores.js、score-timing.js を使用します。落下譜の組み立てと表示は falling.js にまとめています。

テストは `node --test tests/*.test.cjs` と `python3 -m unittest discover -s tests -p '*_test.py'` で実行できます。

### 端末内の同期譜

選曲欄の「同期譜を選択」から、手持ちの時刻付きHTML（`tools/import-sync.py` 対応形式）またはその出力JSONを読み込めます。JSONは同じ動画の `video`、`points`（拍・秒・実音コード名の組）、`end`（終了拍・秒）を含めてください。カポ4の押さえ方は実音から計算します。画像や時刻のない譜面は読み込めません。

動画IDと同期に必要な点だけを同じブラウザ内で保存します。動画の再生にはYouTubeを使います。保存先が使えないときは開いているページ内だけで利用できます。表示タイミングの「同期譜を管理」から差し替え・削除できます。
