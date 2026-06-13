const app = require("./app");
const PORT = process.env.PORT || 4000;

app.listen(PORT, () => {
  console.log(`🚀 社区预约服务已启动: http://localhost:${PORT}`);
});
