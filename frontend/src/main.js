import { createApp } from 'vue'
import 'materialize-css/dist/css/materialize.min.css'
import 'material-icons/iconfont/filled.css'
import 'materialize-css'
import './style.css'
import App from './App.vue'
import router from './router.js'

createApp(App).use(router).mount('#app')
