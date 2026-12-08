export const fileMessages = {
  'zh-CN': {
    files: '文件', remotePath: '远端路径', parentDirectory: '上级目录', openDirectory: '打开目录',
    loadingFiles: '正在读取目录…', emptyDirectory: '此目录为空', retryFiles: '重新检查',
    preview: '文本预览', loadingPreview: '正在读取文本…', backToFiles: '返回文件列表',
    previewHelp: '点击普通文件名称预览 UTF-8 文本，最大支持 1 MiB。预览内容只读，可选中复制。二进制或其他编码的文件可下载后查看。',
    sftpUnavailable: '设备未启用或不允许使用 SFTP，无法传输文件。请联系设备管理员开启 SFTP 后重试。',
    connectForFiles: '连接 SSH 后可浏览设备目录和传输文件',
    upload: '上传文件', download: '下载', startUpload: '开始上传', chooseUpload: '选择或拖入文件',
    fileName: '名称', fileSize: '大小', fileModified: '修改时间', fileActions: '操作',
    fileLimit: '单个文件最大支持 1 GiB', fileRejected: '请选择一个不超过 1 GiB 的普通文件',
    uploadList: '待上传文件', removeUpload: (file) => `移除 ${file.name}`, clearUpload: '清空',
    transferring: '正在传输…', preparingTransfer: '正在准备传输…', cancellingTransfer: '正在取消…',
    uploaded: '上传完成', downloaded: '已传输至浏览器', transferCancelled: '已取消传输',
    transferFailed: '文件传输失败，请检查连接、设备 SFTP 服务与文件权限',
    transferExpired: '下载未开始，地址已过期。请检查浏览器下载提示后重试。',
    invalidTransferURL: '文件传输地址无效', fileRequestFailed: '文件传输请求失败',
    overwriteTitle: '覆盖文件', overwriteMessage: (name) => `设备上已存在「${name}」，是否覆盖？`,
    directoryTruncated: '目录文件较多，当前展示前 2000 项。可通过路径打开具体子目录。',
    fileHelp: '文件传输使用设备的 SFTP 服务。共享用户按连接的 SSH 账号权限访问文件，上传同名文件时需要确认覆盖。关闭连接或锁屏会停止传输。',
    guideFiles: '连接后切换到文件页浏览目录，在路径框输入绝对路径或打开文件夹。点击文件名预览最多 1 MiB 的 UTF-8 文本，点击返回回到列表。可选择本地文件上传，点击文件旁的下载按钮保存到本机。传输时显示进度，可取消。设备未启用 SFTP 时显示提示。',
  },
  'en-US': {
    files: 'Files', remotePath: 'Remote path', parentDirectory: 'Parent directory', openDirectory: 'Open directory',
    loadingFiles: 'Loading directory…', emptyDirectory: 'This directory is empty', retryFiles: 'Check again',
    preview: 'Text preview', loadingPreview: 'Loading text…', backToFiles: 'Back to files',
    previewHelp: 'Click a regular file name to preview UTF-8 text up to 1 MiB. Text is read-only and can be selected and copied. ' +
      'Download binary files or files in other encodings to view them.',
    sftpUnavailable: 'This device has SFTP disabled or disallows it. File transfer is unavailable. Ask its administrator to enable SFTP, then try again.',
    connectForFiles: 'Connect SSH to browse device directories and transfer files',
    upload: 'Upload file', download: 'Download', startUpload: 'Start upload', chooseUpload: 'Choose or drop a file',
    fileName: 'Name', fileSize: 'Size', fileModified: 'Modified', fileActions: 'Actions',
    fileLimit: 'Maximum file size is 1 GiB', fileRejected: 'Choose one regular file up to 1 GiB',
    uploadList: 'File to upload', removeUpload: (file) => `Remove ${file.name}`, clearUpload: 'Clear',
    transferring: 'Transferring…', preparingTransfer: 'Preparing transfer…', cancellingTransfer: 'Cancelling…',
    uploaded: 'Upload completed', downloaded: 'Transferred to browser', transferCancelled: 'Transfer cancelled',
    transferFailed: 'File transfer failed. Check the connection, device SFTP service, and file permissions.',
    transferExpired: 'The download did not start before the link expired. Check browser download prompts and try again.',
    invalidTransferURL: 'Invalid file transfer address', fileRequestFailed: 'File transfer request failed',
    overwriteTitle: 'Overwrite file', overwriteMessage: (name) => `“${name}” already exists on the device. Overwrite it?`,
    directoryTruncated: 'Showing the first 2,000 entries. Open a specific subdirectory using its path.',
    fileHelp: 'File transfer uses the device’s SFTP service. Shared users access files with the connection’s SSH account permissions. ' +
      'Overwriting requires confirmation. Disconnecting or locking stops transfers.',
    guideFiles: 'After connecting, open Files to browse directories. Enter an absolute path or open a folder. ' +
      'Click a file name to preview UTF-8 text up to 1 MiB, then return to the list. ' +
      'Choose a local file to upload, or download a remote file to your computer. Transfers show progress and can be cancelled. ' +
      'A message appears when the device has SFTP disabled.',
  },
};
