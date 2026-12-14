# 交付与证据

2026-12-14 · 文档与 WEB-02 变更。原始工作目录没有 Git 元数据，独立 backend 检出保留原始手册，当前整合版在 [本地手册](README.md)。

- 契约。旧 YAML 因内联描述被逗号拆分导致 OpenAPI 校验失败。修复后 `python -X utf8 packages/contracts/check.py` 通过 96 个操作、21 类资源、10 类事件及 14 个样例。此检查不执行网络请求。
- 前端。WEB-02 的 6 项单测、34 项浏览器测试、生产构建与静态子路径验证通过。另采集 22 份 MSW 响应，与 14 份样例一起通过校验。截图和体积对比见[交付记录](frontend/DELIVERY.md)。
- Java、真实鉴权与数据库事务、Agent 服务与模型评测均未实施。A03 仍待确认。

## WEB-03 全站控件

[设计规范](frontend/DESIGN-SYSTEM.md)和[验收截图](frontend/DELIVERY.md)已更新。14 处手写原生选择器统一改造，44 项 Chromium 测试与 6 项单测通过。仅本地验收，未在该批次发布。
