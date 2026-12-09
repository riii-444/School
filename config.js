/* ★ここに Supabase の接続情報を入れます(手順は SETUP.md を見てください)
   ・supabaseUrl      … Project URL(例: https://xxxxxxxx.supabase.co)
   ・supabaseAnonKey  … anon public キー
   この2つは公開されても問題ない設計の値です(データはDB側の権限で守られています)。
   ただし「service_role」キーは絶対にここへ書かないでください。

   空のままだと「デモモード」(そのブラウザの中だけに保存)で動きます。 */
window.YV_CONFIG = {
  supabaseUrl: 'https://akvtvpywhilyuliqemqn.supabase.co/rest/v1/',
  supabaseAnonKey: 'sb_publishable_DMurx6CDQNGyzGV6ZJDHoA_bjL07zj9'
};
