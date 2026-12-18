import styles from './css/confirmationDialog.module.css';
import { useStore } from '../context/store';

const Alert = () => {
    const { currentAlert, genAlert } = useStore();
    if (!currentAlert) return;

    const onClose = () => {
        if (currentAlert.onClose) currentAlert.onClose();
        genAlert(false);
    };
    const onAgree = () => {
        if (currentAlert.onConfirm) currentAlert.onConfirm();
        genAlert(false);
    };
    return (
        <div className={styles.dialogOverlay} onClick={onClose}>
            <div className={styles.dialogContent} onClick={(e) => e.stopPropagation()}>
                <h3 className={styles.dialogTitle}>{currentAlert.title}</h3>
                {/* `block` lets a message carry <p>/<ul> (JSX). Messages are never parsed as an
                    HTML string: they used to include server data (shop names, product titles),
                    which was an XSS hole. */}
                {currentAlert.block
                    ? <div className={styles.dialogMessage}>{currentAlert.message}</div>
                    : <p className={styles.dialogMessage}>{currentAlert.message}</p>
                }
                <div className={styles.buttonsContainer}>
                    <button
                        className={`${styles.button} ${styles.cancelButton}`}
                        onClick={onClose}
                    >
                        {currentAlert.cancelText}
                    </button>
                    <button
                        className={`${styles.button} ${styles.confirmButton}`}
                        onClick={onAgree}
                    >
                        {currentAlert.confirmText}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default Alert;